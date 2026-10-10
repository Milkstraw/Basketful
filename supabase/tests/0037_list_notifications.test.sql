-- #71: only a person's quick-add records an author; nobody can forge one or
-- silence a notification; subscriptions are own-rows-only; the notifier's RPC
-- is service-role only and leaks no item names.
-- Spec: docs/specs/71-list-push-notifications.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.stores (id, household_id, name, position, is_default) values
  ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', 'Winco', 0, true);
insert into public.profiles (user_id, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'Will');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- Part 1: authorship.
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-27',
  '60000000-0000-0000-0000-00000000000a', 'milk');
select is(
  (select added_by from public.plan_items where name = 'milk'),
  '00000000-0000-0000-0000-0000000000a1'::uuid,
  'quick_add_item records the caller as added_by'
);
select is(
  (select notified_at from public.plan_items where name = 'milk'),
  null::timestamptz,
  'and leaves notified_at empty'
);

-- The plan copy carries the item across with no author.
select lives_ok(
  $$ select public.copy_last_week('10000000-0000-0000-0000-000000000000', '2026-10-04') $$,
  'copy last week'
);
select results_eq(
  $$ select i.added_by from public.plan_items i join public.plans p on p.id = i.plan_id
     where p.week_start = '2026-10-04' $$,
  $$ values (null::uuid) $$,
  'a copied item has no author'
);

-- The rollover too.
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-10-04',
  '60000000-0000-0000-0000-00000000000a', 'eggs');
select lives_ok(
  $$ select public.finish_plan((select id from public.plans where week_start = '2026-10-04'), true) $$,
  'finish the week, rolling items over'
);
select results_eq(
  $$ select i.name, i.added_by from public.plan_items i join public.plans p on p.id = i.plan_id
     where p.week_start = '2026-10-11' order by i.name $$,
  $$ values ('eggs', null::uuid), ('milk', null::uuid) $$,
  'rolled-over items have no author'
);

-- Direct inserts: only yourself, and never notified_at.
select lives_ok(
  $$ insert into public.plan_items (plan_id, name, is_manual, added_by)
     select id, 'bread', true, '00000000-0000-0000-0000-0000000000a1' from public.plans where week_start = '2026-09-27' $$,
  'a direct insert may name the caller as author'
);
select throws_ok(
  $$ insert into public.plan_items (plan_id, name, is_manual, added_by)
     select id, 'forged', true, '00000000-0000-0000-0000-0000000000a2' from public.plans where week_start = '2026-09-27' $$,
  '42501', null, 'naming someone else as author is refused'
);
select throws_ok(
  $$ insert into public.plan_items (plan_id, name, is_manual, notified_at)
     select id, 'silenced', true, now() from public.plans where week_start = '2026-09-27' $$,
  '42501', null, 'setting notified_at on insert is refused'
);
select throws_ok(
  $$ update public.plan_items set added_by = '00000000-0000-0000-0000-0000000000a2' where name = 'milk' $$,
  '42501', null, 'changing added_by is refused'
);
select throws_ok(
  $$ update public.plan_items set notified_at = now() where name = 'milk' $$,
  '42501', null, 'setting notified_at is refused'
);
select lives_ok(
  $$ update public.plan_items set is_checked = true where name = 'bread' $$,
  'other updates are untouched'
);

-- Part 2: subscriptions are own-rows-only.
select lives_ok(
  $$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
     values ('00000000-0000-0000-0000-0000000000a1', 'https://push.example/a1', 'k', 'a') $$,
  'a member saves their own device'
);
select throws_ok(
  $$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
     values ('00000000-0000-0000-0000-0000000000a2', 'https://push.example/forged', 'k', 'a') $$,
  '42501', null, 'saving a device for someone else is refused'
);
select throws_ok(
  $$ select public.list_pending_list_additions() $$,
  '42501', null, 'authenticated cannot call the notifier RPC'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is((select count(*)::int from public.push_subscriptions), 0, 'the other member cannot see my devices');
delete from public.push_subscriptions;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-0000000000a2', 'https://push.example/a2', 'k2', 'a2');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok(
  $$ select public.list_pending_list_additions() $$,
  '42501', null, 'anon cannot call the notifier RPC'
);

-- Part 3: the service role reads and marks.
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is((select count(*)::int from public.push_subscriptions), 2, 'deleting another member''s device did nothing');
create temp table pending as select public.list_pending_list_additions() as j;
select results_eq(
  $$ select (x ->> 'store_name'), (x ->> 'adder_name'), (x ->> 'week_start') from pending, jsonb_array_elements(j -> 'items') x
     order by x ->> 'store_name' nulls last $$,
  $$ values ('Winco', 'Will', '2026-09-27'), (null, 'Will', '2026-09-27') $$,
  'pending items: milk and bread on the open week, not eggs on the finished one'
);
select is(
  (select count(*)::int from pending, jsonb_array_elements(j -> 'items') x where x ? 'name'),
  0,
  'no item names leave the database'
);
select is(
  (select array_agg(x ->> 'endpoint' order by x ->> 'endpoint') from pending, jsonb_array_elements(j -> 'subscriptions') x),
  array['https://push.example/a1', 'https://push.example/a2'],
  'both devices in the household'
);
select lives_ok(
  $$ update public.plan_items set notified_at = now() where name = 'milk' $$,
  'the service role marks a row notified'
);
select is(
  (select jsonb_array_length(public.list_pending_list_additions() -> 'items')),
  1,
  'and it is no longer pending'
);
select is(
  (select jsonb_array_length(public.list_pending_list_additions() -> 'subscriptions')),
  2,
  'with the household''s devices'
);

-- Deleting a user who authored rows nulls added_by through the foreign key,
-- which the guard must let through (admin_reject_account, the dashboard).
reset role;
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1' $$,
  'a user who quick-added items can still be deleted'
);

select * from finish();
rollback;
