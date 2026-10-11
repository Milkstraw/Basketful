-- #70: household display names.
--
-- A person was an auth.users row plus a household_members row and nothing
-- else, so the app could not say who did something. One label per account,
-- chosen on the waiting-for-approval screen (before the account belongs to any
-- household) and changeable from Settings. #71 puts it in a push notification.
-- Spec: docs/specs/70-household-display-names.md.
--
-- Not user_settings: its only policy is select-own, so the other member could
-- never read the name. Not household_members: a pending account has no row
-- there yet.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- The client refuses the same inputs first (src/lib/displayName.ts); this is
  -- the backstop. No control characters keeps a pasted newline out of #71's
  -- notification title.
  display_name text not null check (
    char_length(display_name) between 1 and 30
    and display_name = btrim(display_name)
    and display_name !~ '[[:cntrl:]]'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Same shape as is_household_member: security definer to read
-- household_members without recursing through its policy, the caller fixed
-- inside via auth.uid().
create or replace function public.shares_household_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members mine
    join public.household_members theirs on theirs.household_id = mine.household_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user_id
  );
$$;
revoke execute on function public.shares_household_with(uuid) from public, anon;
grant execute on function public.shares_household_with(uuid) to authenticated;

alter table public.profiles enable row level security;
-- The own-row arm is load-bearing: a pending account is in no household, so
-- without it the account could write a row it could never read back.
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_household_with(user_id));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- No delete policy: a profile leaves with its auth.users row.

select public.record_schema_version(36);
