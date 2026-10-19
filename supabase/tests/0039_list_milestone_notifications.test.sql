-- #130: the list is "finished" once, by the person who closed the last open
-- item, and "made" once, by the first generation of this week's list. Clients
-- never see the events; the notifier's RPC returns them.
-- Spec: docs/specs/130-list-milestone-notifications.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@example.com');
insert into public.households (id, name) values ('10000000-0000-0000-0000-000000000000', 'House A');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2', 'member');
insert into public.profiles (user_id, display_name) values ('00000000-0000-0000-0000-0000000000a1', 'Wil');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-0000000000a2', 'https://push.example/a2', 'k', 'a');
insert into public.stores (id, household_id, name, position, is_default) values
  ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', 'Winco', 0, true),
  ('60000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000000', 'Costco', 1, false);
-- p1: a past week with one item per store. p2: one item, closed by the service
-- role. p3: this week. p4: next week.
-- p5: a list never generated (rolled-over items only). p6: a finished week.
insert into public.plans (id, household_id, week_start, generated_at, status) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', current_date - 14, now(), 'shopping'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000000', current_date - 21, now(), 'shopping'),
  ('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000000', current_date - 28, null, 'planning'),
  ('30000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000000', current_date - 35, now(), 'done');
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000000', current_date),
  ('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000000', current_date + 7);
insert into public.plan_items (id, plan_id, store_id, name) values
  ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-00000000000a', 'milk'),
  ('40000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-00000000000b', 'paper towels'),
  ('40000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', '60000000-0000-0000-0000-00000000000a', 'eggs'),
  ('40000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000005', '60000000-0000-0000-0000-00000000000a', 'rice'),
  ('40000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000006', '60000000-0000-0000-0000-00000000000a', 'flour');

-- The finished list.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
update public.plan_items set is_checked = true where id = '40000000-0000-0000-0000-000000000001';
reset role;
select is((select count(*)::int from public.list_events), 0, 'an item still open on another store: not finished');

set local role authenticated;
update public.plan_items set is_skipped = true where id = '40000000-0000-0000-0000-000000000002';
reset role;
select results_eq(
  $$ select kind, actor from public.list_events where plan_id = '30000000-0000-0000-0000-000000000001' $$,
  $$ values ('list_finished', '00000000-0000-0000-0000-0000000000a1'::uuid) $$,
  'skipping the last open item finishes the list, by the person who did it'
);

set local role authenticated;
update public.plan_items set is_checked = false where id = '40000000-0000-0000-0000-000000000001';
update public.plan_items set is_checked = true where id = '40000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select count(*)::int from public.list_events where plan_id = '30000000-0000-0000-0000-000000000001'),
  1,
  'unchecking and re-checking does not finish it twice'
);

-- A list not yet generated, or on a finished week, is not "finished".
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
update public.plan_items set is_checked = true where id in ('40000000-0000-0000-0000-000000000005', '40000000-0000-0000-0000-000000000006');
reset role;
select is(
  (select count(*)::int from public.list_events where plan_id = '30000000-0000-0000-0000-000000000005'),
  0,
  'ticking rolled-over items before the list is made records nothing'
);
select is(
  (select count(*)::int from public.list_events where plan_id = '30000000-0000-0000-0000-000000000006'),
  0,
  'ticking a leftover on a finished week records nothing'
);

-- No person, no event.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
update public.plan_items set is_checked = true where id = '40000000-0000-0000-0000-000000000003';
reset role;
select is(
  (select count(*)::int from public.list_events where plan_id = '30000000-0000-0000-0000-000000000002'),
  0,
  'a service-role update records nothing'
);

-- The made list.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ select public.generate_plan_items('30000000-0000-0000-0000-000000000003', '[]'::jsonb) $$,
  'generate this week''s list'
);
reset role;
select results_eq(
  $$ select kind, actor from public.list_events where plan_id = '30000000-0000-0000-0000-000000000003' $$,
  $$ values ('list_made', '00000000-0000-0000-0000-0000000000a1'::uuid) $$,
  'the first generation of this week''s list is recorded'
);
set local role authenticated;
select public.generate_plan_items('30000000-0000-0000-0000-000000000003', '[]'::jsonb);
select public.generate_plan_items('30000000-0000-0000-0000-000000000004', '[]'::jsonb);
reset role;
select is(
  (select count(*)::int from public.list_events where plan_id = '30000000-0000-0000-0000-000000000003'),
  1,
  'regenerating records nothing more'
);
select is(
  (select count(*)::int from public.list_events where plan_id = '30000000-0000-0000-0000-000000000004'),
  0,
  'next week''s list records nothing'
);

-- Clients never touch the events.
set local role authenticated;
select is((select count(*)::int from public.list_events), 0, 'a member cannot read events');
select throws_ok(
  $$ insert into public.list_events (plan_id, kind, actor)
     values ('30000000-0000-0000-0000-000000000004', 'list_made', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'a member cannot write events'
);
select throws_ok(
  $$ select public.record_list_made() $$,
  '42501', null, 'a member cannot call the trigger functions'
);
reset role;

-- The notifier's read.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
create temp table pending as select public.list_pending_list_additions() as j;
select results_eq(
  $$ select x ->> 'kind', x ->> 'actor_name', x ->> 'plan_status', x ->> 'week_start'
     from pending, jsonb_array_elements(j -> 'events') x order by x ->> 'kind' $$,
  $$ values ('list_finished', 'Wil', 'shopping', (current_date - 14)::text),
            ('list_made', 'Wil', 'planning', current_date::text) $$,
  'both events, with the actor''s name and the plan''s status'
);
select is(
  (select jsonb_array_length(j -> 'items') from pending),
  0,
  'no quick-adds pending'
);
select is(
  (select array_agg(x ->> 'endpoint') from pending, jsonb_array_elements(j -> 'subscriptions') x),
  array['https://push.example/a2'],
  'devices come for households with only events pending'
);
select lives_ok(
  $$ update public.list_events set notified_at = now() $$,
  'the service role marks events sent'
);
select is(
  (select jsonb_array_length(public.list_pending_list_additions() -> 'events')),
  0,
  'and they are no longer pending'
);

select * from finish();
rollback;
