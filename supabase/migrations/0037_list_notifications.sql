-- #71: a push notification when someone adds to a store's list.
--
-- Who added a row was unknowable: is_manual is also set by the rollover
-- (0016), the plan copy (0012) and a restore (0018). A person typing a name
-- into a list happens in one place, quick_add_item (0033), so authorship is a
-- column only that function writes. notified_at records that the notifier
-- (netlify/functions/notify-list-additions.mts) has dealt with the row.
-- Spec: docs/specs/71-list-push-notifications.md.

-- No default, so every bulk path leaves it null and never notifies.
alter table public.plan_items
  add column added_by uuid references auth.users (id) on delete set null,
  add column notified_at timestamptz;

-- The notifier's only query: stays small forever.
create index plan_items_pending_notify_idx on public.plan_items (created_at)
  where added_by is not null and notified_at is null;

-- Without this added_by is a claim any household member could forge, and
-- notified_at something a client could set to silence a notification.
-- Security invoker on purpose: current_user is then the PostgREST role. As
-- security definer it would be the owner for every caller and let all through.
-- Only the client roles are checked. The service role marks rows notified;
-- owner-run code (security definer functions, the auth.users foreign key
-- nulling added_by when a user is deleted) never takes these from a client.
create or replace function public.guard_plan_item_notify_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.added_by is not null and new.added_by is distinct from (select auth.uid()) then
      raise exception 'added_by must be the caller' using errcode = '42501';
    end if;
    if new.notified_at is not null then
      raise exception 'notified_at is set by the notifier' using errcode = '42501';
    end if;
  elsif new.added_by is distinct from old.added_by or new.notified_at is distinct from old.notified_at then
    raise exception 'added_by and notified_at cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger plan_items_guard_notify_columns before insert or update on public.plan_items
  for each row execute function public.guard_plan_item_notify_columns();

-- One row per device (endpoint), never per user.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- What the notifier needs and nothing else: no item names, no emails. Flat
-- rows; the grouping and timing live in listNotifications.ts, where they are
-- tested with a fixed clock.
create or replace function public.list_pending_list_additions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with items as (
    select it.id, it.plan_id, p.week_start, p.household_id, it.store_id,
      s.name as store_name, it.added_by, pr.display_name as adder_name, it.created_at
    from public.plan_items it
    join public.plans p on p.id = it.plan_id
    left join public.stores s on s.id = it.store_id
    left join public.profiles pr on pr.user_id = it.added_by
    where it.added_by is not null
      and it.notified_at is null
      and p.status in ('planning', 'shopping')
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from items i), '[]'::jsonb),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', ps.user_id, 'household_id', m.household_id,
        'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth
      ))
      from public.push_subscriptions ps
      join public.household_members m on m.user_id = ps.user_id
      where m.household_id in (select household_id from items)
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.list_pending_list_additions() from public, anon, authenticated;
grant execute on function public.list_pending_list_additions() to service_role;

-- 0033's function with one change: the row records who added it.
create or replace function public.quick_add_item(
  p_household_id uuid,
  p_week_start date,
  p_store_id uuid,
  p_name text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan_id uuid;
begin
  if p_name is null or btrim(p_name) = '' then
    raise exception 'an item needs a name' using errcode = '22023';
  end if;

  v_plan_id := public.ensure_plan(p_household_id, p_week_start);

  -- Under RLS another household's stores read as missing, so this also stops
  -- an item being attached to a store that is not ours.
  if p_store_id is not null and not exists (
    select 1 from public.stores s
    where s.id = p_store_id and s.household_id = p_household_id
  ) then
    raise exception 'store not found' using errcode = '22023';
  end if;

  insert into public.plan_items (plan_id, store_id, name, is_manual, category, added_by)
  values (v_plan_id, p_store_id, btrim(p_name), true, 'Other', (select auth.uid()));

  return v_plan_id;
end;
$$;
revoke execute on function public.quick_add_item(uuid, date, uuid, text) from public, anon;
grant execute on function public.quick_add_item(uuid, date, uuid, text) to authenticated;

select public.record_schema_version(37);
