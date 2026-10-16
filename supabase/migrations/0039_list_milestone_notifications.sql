-- #130: tell the household when the shopping list is finished, and when this
-- week's list is made.
--
-- Nothing recorded who checked an item or who generated the list, so two
-- triggers record each moment once per plan, with the person from auth.uid().
-- The notifier (netlify/functions/notify-list-additions.mts) reads them through
-- the same service-role RPC as quick-adds and marks them sent.
-- Spec: docs/specs/130-list-milestone-notifications.md.

create table public.list_events (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  kind text not null check (kind in ('list_finished', 'list_made')),
  actor uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  -- Once per plan per kind: unchecking and re-checking, or regenerating, never
  -- announces it again.
  unique (plan_id, kind)
);
create index list_events_pending_idx on public.list_events (created_at)
  where notified_at is null;
-- No policies: only the owner-run triggers below and the service role touch it.
alter table public.list_events enable row level security;

-- Security definer so it can write list_events; the actor still comes from
-- the caller's JWT. No user (a service-role or owner update) records nothing.
-- Only a generated list on an open week counts: a few rolled-over items ticked
-- before the list is made, or a leftover on an old finished week, must not use
-- up the one "finished" announcement.
create or replace function public.record_list_finished()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  -- Lock the plan so two people ticking the last two items at once are
  -- serialized: the second sees the first's tick and records the event.
  perform 1 from public.plans p
  where p.id = new.plan_id and p.generated_at is not null and p.status <> 'done'
  for update;
  if not found then
    return null;
  end if;
  if not exists (
    select 1 from public.plan_items it
    where it.plan_id = new.plan_id and not it.is_checked and not it.is_skipped
  ) then
    insert into public.list_events (plan_id, kind, actor)
    values (new.plan_id, 'list_finished', (select auth.uid()))
    on conflict (plan_id, kind) do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.record_list_finished() from public, anon, authenticated;
create trigger plan_items_record_list_finished
  after update of is_checked, is_skipped on public.plan_items
  for each row when (new.is_checked or new.is_skipped)
  execute function public.record_list_finished();

-- generate_plan_items sets generated_at; only the first time counts, and only
-- for the week that contains today (UTC), so planning ahead stays quiet.
create or replace function public.record_list_made()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or not (current_date between new.week_start and new.week_start + 6) then
    return null;
  end if;
  insert into public.list_events (plan_id, kind, actor)
  values (new.id, 'list_made', (select auth.uid()))
  on conflict (plan_id, kind) do nothing;
  return null;
end;
$$;
revoke execute on function public.record_list_made() from public, anon, authenticated;
create trigger plans_record_list_made
  after update of generated_at on public.plans
  for each row when (old.generated_at is null and new.generated_at is not null)
  execute function public.record_list_made();

-- 0037's read, now with the events too, so the notifier still makes one call
-- per run. Events carry the plan's status: a "finished" event is sent even on
-- a plan finished a minute later; the planner drops a "made" one on a done plan.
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
  ),
  events as (
    select e.id, e.plan_id, p.week_start, p.household_id, e.kind, e.actor,
      pr.display_name as actor_name, p.status as plan_status, e.created_at
    from public.list_events e
    join public.plans p on p.id = e.plan_id
    left join public.profiles pr on pr.user_id = e.actor
    where e.notified_at is null
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at) from items i), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at) from events e), '[]'::jsonb),
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', ps.user_id, 'household_id', m.household_id,
        'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth
      ))
      from public.push_subscriptions ps
      join public.household_members m on m.user_id = ps.user_id
      where m.household_id in (select household_id from items union select household_id from events)
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.list_pending_list_additions() from public, anon, authenticated;
grant execute on function public.list_pending_list_additions() to service_role;

select public.record_schema_version(39);
