-- #79: quick_add_item creates the week's plan if it is missing and adds the
-- item, in one transaction, under the caller's RLS.
-- Spec: docs/specs/79-quick-add-empty-week.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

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
  ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', 'Winco', 0, true),
  ('60000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-000000000000', 'Their store', 0, true);
-- A week that already has a plan, with a recipe-less item on it.
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-13');

-- anon cannot call it at all.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-10-04',
       '60000000-0000-0000-0000-00000000000a', 'milk') $$,
  '42501',
  null,
  'anon cannot execute it'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- A week with no plan: the plan appears, with its seven days, and the item is on it.
select is(
  (select count(*)::int from public.plans where household_id = '10000000-0000-0000-0000-000000000000' and week_start = '2026-10-04'),
  0,
  'the new week starts with no plan'
);
select lives_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-10-04',
       '60000000-0000-0000-0000-00000000000a', 'milk') $$,
  'quick-adds to a week with no plan'
);
select is(
  (select count(*)::int from public.plans where household_id = '10000000-0000-0000-0000-000000000000' and week_start = '2026-10-04'),
  1,
  'which creates the plan'
);
select is(
  (select count(*)::int from public.plan_days d join public.plans p on p.id = d.plan_id
   where p.household_id = '10000000-0000-0000-0000-000000000000' and p.week_start = '2026-10-04'),
  7,
  'with its seven days'
);
select is(
  (select count(*)::int from public.plan_recipes r join public.plans p on p.id = r.plan_id
   where p.household_id = '10000000-0000-0000-0000-000000000000' and p.week_start = '2026-10-04'),
  0,
  'and no recipes'
);
select results_eq(
  $$ select i.name, i.store_id, i.is_manual, i.category from public.plan_items i join public.plans p on p.id = i.plan_id
     where p.household_id = '10000000-0000-0000-0000-000000000000' and p.week_start = '2026-10-04' $$,
  $$ values ('milk', '60000000-0000-0000-0000-00000000000a'::uuid, true, 'Other') $$,
  'the item is a manual one under the store, in Other'
);

-- The function returns the plan's id.
select is(
  public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-10-04',
    '60000000-0000-0000-0000-00000000000a', 'eggs'),
  (select id from public.plans where household_id = '10000000-0000-0000-0000-000000000000' and week_start = '2026-10-04'),
  'it returns the plan id'
);

-- A week that already has a plan: same plan, no second one.
select is(
  public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
    '60000000-0000-0000-0000-00000000000a', 'bread'),
  '30000000-0000-0000-0000-000000000000'::uuid,
  'an existing week keeps its plan'
);
select is(
  (select count(*)::int from public.plans where household_id = '10000000-0000-0000-0000-000000000000' and week_start = '2026-09-13'),
  1,
  'and no second plan appears'
);

-- The other member, on the same new week: the same plan, two items.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is(
  public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-10-04',
    '60000000-0000-0000-0000-00000000000a', 'butter'),
  (select id from public.plans where household_id = '10000000-0000-0000-0000-000000000000' and week_start = '2026-10-04'),
  'a second member lands on the same plan'
);
select is(
  (select count(*)::int from public.plans where household_id = '10000000-0000-0000-0000-000000000000' and week_start = '2026-10-04'),
  1,
  'so the week has one plan'
);
select is(
  (select count(*)::int from public.plan_items i join public.plans p on p.id = i.plan_id
   where p.household_id = '10000000-0000-0000-0000-000000000000' and p.week_start = '2026-10-04'),
  3,
  'and all three items are on it'
);

-- No store is allowed: the column is nullable, and the item is simply on no store's tab.
select lives_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-10-04', null, 'string') $$,
  'a null store is allowed'
);
select is(
  (select store_id from public.plan_items where name = 'string'),
  null,
  'and the item has no store'
);

-- A blank name is refused.
select throws_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-10-04',
       '60000000-0000-0000-0000-00000000000a', '   ') $$,
  '22023',
  'an item needs a name',
  'a blank name is refused'
);

-- A store that is not the household's is refused, and nothing is written.
select throws_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-11-01',
       '60000000-0000-0000-0000-00000000000b', 'sneaky') $$,
  '22023',
  'store not found',
  'another household''s store is refused'
);

-- A member of another household can write to neither a new week nor an existing one.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-12-06',
       '60000000-0000-0000-0000-00000000000a', 'intruder') $$,
  '42501',
  null,
  'a non-member cannot quick-add to a new week'
);
select throws_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
       '60000000-0000-0000-0000-00000000000a', 'intruder') $$,
  '42501',
  null,
  'nor to a week that already has a plan'
);

-- Nothing was written by any of the refused calls. Read as the migration role,
-- which RLS does not filter, so every count is scoped to the fixture household:
-- the local database is shared and never reset, and another household may have
-- a real plan on one of these weeks.
reset role;
select is(
  (select count(*)::int from public.plan_items i join public.plans p on p.id = i.plan_id
   where p.household_id = '10000000-0000-0000-0000-000000000000' and i.name in ('intruder', 'sneaky')),
  0,
  'a refused call writes no item'
);
select is(
  (select count(*)::int from public.plans
   where household_id = '10000000-0000-0000-0000-000000000000' and week_start in ('2026-11-01', '2026-12-06')),
  0,
  'and leaves no plan behind'
);

select * from finish();
rollback;
