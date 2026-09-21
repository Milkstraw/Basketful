-- P7-01/P7-02: who is an admin, the audit log, and the account queue (spec 14).
--
-- Approving an account today means opening the Supabase Table Editor and
-- setting approved_at by hand. That needs a laptop and leaves no trace of who
-- did it. These two tables plus four RPCs replace it.
--
-- household_members.role is deliberately NOT the admin check: a household
-- owner must not gain reach into other households. Admin is its own table.
-- The client reads its own platform_admins row only to decide whether to show
-- the entrance; that read is cosmetic. Every privileged action below is a
-- security definer RPC that raises 42501 unless the caller is an admin, so
-- bypassing the UI achieves nothing and the service-role key stays out of it.

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.platform_admins enable row level security;
-- Select-own only, and no write policy: admins come from migrations.
create policy platform_admins_select_own on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- security definer so the select-own policy on platform_admins does not make
-- this self-referential. Granted to anon as well as authenticated: it returns
-- false for a null auth.uid(), and a signed-out caller should get that answer
-- rather than a permission error.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins a where a.user_id = (select auth.uid())
  );
$$;
revoke execute on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated, anon;

-- Append-only. These writes land in other people's data, and without the log
-- there is no answer to "when did this recipe appear in our library".
-- target_user_id carries no foreign key on purpose: admin_reject_account
-- deletes the account and the log row has to outlive it.
create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users (id),
  action text not null,
  target_household_id uuid,
  target_user_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index admin_audit_log_created_at_idx on public.admin_audit_log (created_at desc);

alter table public.admin_audit_log enable row level security;
-- Select for admins, and nothing else. No insert, update or delete policy,
-- ever: rows arrive through admin_log below, which runs as the table owner.
create policy admin_audit_log_select_admin on public.admin_audit_log for select to authenticated
  using (public.is_platform_admin());

-- Internal. Called from inside each RPC body in the same transaction as the
-- action, never from a trigger: a trigger would silently miss the RPCs that do
-- not touch a logged table.
create or replace function public.admin_log(
  p_action text,
  p_household uuid,
  p_user uuid,
  p_detail jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.admin_audit_log (actor_user_id, action, target_household_id, target_user_id, detail)
  values ((select auth.uid()), p_action, p_household, p_user, coalesce(p_detail, '{}'::jsonb));
$$;
revoke execute on function public.admin_log(text, uuid, uuid, jsonb) from public, anon, authenticated;

-- Reads are not logged in this phase (spec 14 says every write is logged and
-- is silent on reads).
create or replace function public.admin_list_pending()
returns table (user_id uuid, email text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  return query
    select a.user_id, a.email, a.created_at
    from public.account_approvals a
    where a.approved_at is null
    order by a.created_at, a.user_id;
end;
$$;
revoke execute on function public.admin_list_pending() from public, anon;
grant execute on function public.admin_list_pending() to authenticated;

create or replace function public.admin_approve_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_approved_at timestamptz;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  -- for update, the way create_household locks this row: two admins approving
  -- at once means the second waits and sees the first's value.
  select a.approved_at into v_approved_at
  from public.account_approvals a where a.user_id = p_user_id
  for update;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;

  -- Idempotent on the data: a second approve leaves the first timestamp alone
  -- rather than rewriting history. It still logs, because the log records
  -- attempts.
  update public.account_approvals
  set approved_at = coalesce(v_approved_at, now())
  where user_id = p_user_id;

  perform public.admin_log('approve_account', null, p_user_id, '{}'::jsonb);
end;
$$;
revoke execute on function public.admin_approve_account(uuid) from public, anon;
grant execute on function public.admin_approve_account(uuid) to authenticated;

create or replace function public.admin_revoke_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  perform 1 from public.account_approvals a where a.user_id = p_user_id for update;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;

  -- The account falls back to "waiting for approval" on its next load.
  update public.account_approvals set approved_at = null where user_id = p_user_id;

  perform public.admin_log('revoke_account', null, p_user_id, '{}'::jsonb);
end;
$$;
revoke execute on function public.admin_revoke_account(uuid) from public, anon;
grant execute on function public.admin_revoke_account(uuid) to authenticated;

-- The one irreversible action here: a stray Google sign-up that is never going
-- to be a member. It is not offered for an account that is already a household
-- member - removing a member is admin_remove_member in P7-03, and deleting
-- their account is not the same act.
create or replace function public.admin_reject_account(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select a.email into v_email
  from public.account_approvals a where a.user_id = p_user_id
  for update;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.household_members m where m.user_id = p_user_id) then
    raise exception 'account is a household member' using errcode = '42501';
  end if;

  -- Log first, while the email is still readable, and keep the id in the row
  -- itself. account_approvals goes with it: auth.users cascades.
  perform public.admin_log('reject_account', null, p_user_id, jsonb_build_object('email', v_email));

  delete from auth.users where id = p_user_id;
end;
$$;
revoke execute on function public.admin_reject_account(uuid) from public, anon;
grant execute on function public.admin_reject_account(uuid) to authenticated;

-- The owner, taken from 0005_household_members.sql. Selecting from auth.users
-- keeps this a no-op on a local database where that account does not exist.
insert into public.platform_admins (user_id)
select u.id from auth.users u where u.id = '6f399218-bba5-49b2-a8b0-328fbbaba1e4'
on conflict (user_id) do nothing;
