-- #73: quick_add_item files an item under the category the phone found and
-- merges into a row already on the list; set_item_placement writes the
-- catalog under the key it is given. Spec: docs/specs/73-quick-add-categorize.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.stores (id, household_id, name, position, is_default) values
  ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', 'Winco', 0, true),
  ('60000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-000000000000', 'Their store', 0, true);
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', '2026-09-13'),
  ('30000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-000000000000', '2026-09-13');
-- A ticked, skipped row on A's list, and a row on B's list.
insert into public.plan_items (id, plan_id, store_id, name, is_manual, category, is_checked, is_skipped) values
  ('70000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-00000000000a',
   '60000000-0000-0000-0000-00000000000a', 'Kumquat', true, 'Produce', true, true),
  ('70000000-0000-0000-0000-0000000000b1', '30000000-0000-0000-0000-00000000000b',
   '60000000-0000-0000-0000-00000000000b', 'Theirs', true, 'Produce', true, false);

-- anon can call neither function.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok(
  $$ select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
       '60000000-0000-0000-0000-00000000000a', 'Milk', 'Dairy & Eggs', null) $$,
  '42501', null, 'anon cannot quick-add'
);
select throws_ok(
  $$ select public.set_item_placement('70000000-0000-0000-0000-0000000000a1', 'Produce',
       '60000000-0000-0000-0000-00000000000a', 'kumquat') $$,
  '42501', null, 'anon cannot set a placement'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- The category the phone found is the row's category.
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
  '60000000-0000-0000-0000-00000000000a', 'Oat milk', 'Dairy & Eggs', null);
select is(
  (select category from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Oat milk'),
  'Dairy & Eggs',
  'a known item lands in its aisle'
);

-- The old four-argument call still works and still files under Other.
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
  '60000000-0000-0000-0000-00000000000a', 'Twine');
select is(
  (select category from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Twine'),
  'Other',
  'the old call shape files under Other'
);

-- A blank category files under Other.
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
  '60000000-0000-0000-0000-00000000000a', 'Tape', '  ', null);
select is(
  (select category from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Tape'),
  'Other',
  'a blank category files under Other'
);

-- A merge un-ticks and un-skips the row and adds nothing.
select is(
  public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
    '60000000-0000-0000-0000-00000000000a', 'kumquats', 'Other', '70000000-0000-0000-0000-0000000000a1'),
  '30000000-0000-0000-0000-00000000000a'::uuid,
  'a merge returns the plan id'
);
select results_eq(
  $$ select name, category, is_checked, is_skipped from public.plan_items
     where id = '70000000-0000-0000-0000-0000000000a1' $$,
  $$ values ('Kumquat', 'Produce', false, false) $$,
  'the merged row keeps its name and aisle, and is un-ticked and un-skipped'
);
select is(
  (select count(*)::int from public.plan_items
   where plan_id = '30000000-0000-0000-0000-00000000000a' and lower(name) like 'kumquat%'),
  1,
  'and no second row appears'
);

-- A merge id from another household's list is ignored: a new row is added and
-- theirs is untouched (RLS hides it, and the plan check would refuse it anyway).
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
  '60000000-0000-0000-0000-00000000000a', 'Theirs', 'Other', '70000000-0000-0000-0000-0000000000b1');
select is(
  (select count(*)::int from public.plan_items
   where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Theirs'),
  1,
  'another household''s row is not a merge target'
);

-- A merge id from another store tab is ignored: the merge is per tab.
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-13',
  null, 'Kumquat', 'Produce', '70000000-0000-0000-0000-0000000000a1');
select is(
  (select count(*)::int from public.plan_items
   where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Kumquat'),
  2,
  'a row on another store tab is not a merge target'
);

-- A merge id from another week of ours is ignored too.
select public.quick_add_item('10000000-0000-0000-0000-000000000000', '2026-09-20',
  '60000000-0000-0000-0000-00000000000a', 'Kumquat', 'Produce', '70000000-0000-0000-0000-0000000000a1');
select is(
  (select count(*)::int from public.plan_items i join public.plans p on p.id = i.plan_id
   where p.household_id = '10000000-0000-0000-0000-000000000000' and p.week_start = '2026-09-20'
     and i.name = 'Kumquat'),
  1,
  'a row on another week is not a merge target'
);

-- set_item_placement writes the catalog under the key it is given.
select public.set_item_placement(
  (select id from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Twine'),
  'Household', '60000000-0000-0000-0000-00000000000a', 'twine');
select is(
  (select category from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Twine'),
  'Household',
  'the picked aisle moves the row'
);
select results_eq(
  $$ select canonical_name, category, store_id from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and lower(canonical_name) = 'twine' $$,
  $$ values ('twine', 'Household', '60000000-0000-0000-0000-00000000000a'::uuid) $$,
  'and the catalog learns it under the key, not the name as shown'
);

-- Picking again updates the same entry.
select public.set_item_placement(
  (select id from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Twine'),
  'Other', '60000000-0000-0000-0000-00000000000a', 'twine');
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and lower(canonical_name) = 'twine'),
  1,
  'a second pick updates the entry rather than adding one'
);

-- Without the key it behaves as before: the name as shown.
select public.set_item_placement(
  (select id from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Tape'),
  'Household', '60000000-0000-0000-0000-00000000000a');
select is(
  (select category from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'Tape'),
  'Household',
  'the old call shape writes the name as shown'
);

-- A blank key falls back to the name too.
select public.set_item_placement(
  (select id from public.plan_items where plan_id = '30000000-0000-0000-0000-00000000000a' and name = 'Oat milk'),
  'Dairy & Eggs', '60000000-0000-0000-0000-00000000000a', ' ');
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'Oat milk'),
  1,
  'a blank key writes the name as shown'
);

-- Another household's row: not found, and nothing changes.
select throws_ok(
  $$ select public.set_item_placement('70000000-0000-0000-0000-0000000000b1', 'Household',
       '60000000-0000-0000-0000-00000000000a', 'theirs') $$,
  'P0002', null, 'another household''s row cannot be placed'
);

reset role;
select results_eq(
  $$ select is_checked, category from public.plan_items where id = '70000000-0000-0000-0000-0000000000b1' $$,
  $$ values (true, 'Produce') $$,
  'and their row is untouched'
);

select * from finish();
rollback;
