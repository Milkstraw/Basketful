-- P2-07: set_item_placement moves an item and writes the change back to the
-- catalog (spec 4.8), in one transaction.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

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
  ('60000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000000', 'Costco', 1, false);
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-13');
insert into public.plan_items (id, plan_id, store_id, name, category) values
  ('70000000-0000-0000-0000-000000000000', '30000000-0000-0000-0000-000000000000',
   '60000000-0000-0000-0000-00000000000a', 'yellow onion', 'Produce');
-- An existing catalog row for the same name, at the old store, to prove the upsert updates it.
insert into public.ingredient_catalog (household_id, canonical_name, category, store_id) values
  ('10000000-0000-0000-0000-000000000000', 'yellow onion', 'Produce', '60000000-0000-0000-0000-00000000000a');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ select public.set_item_placement('70000000-0000-0000-0000-000000000000', 'Pantry', '60000000-0000-0000-0000-00000000000b') $$,
  'moves the item to Costco and Pantry'
);
select results_eq(
  $$ select category, store_id from public.plan_items where id = '70000000-0000-0000-0000-000000000000' $$,
  $$ values ('Pantry', '60000000-0000-0000-0000-00000000000b'::uuid) $$,
  'the item row is updated'
);
select results_eq(
  $$ select category, store_id from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'yellow onion' $$,
  $$ values ('Pantry', '60000000-0000-0000-0000-00000000000b'::uuid) $$,
  'the existing catalog row is updated, not duplicated'
);

-- A manual item with no catalog row yet: the upsert inserts one.
insert into public.plan_items (id, plan_id, store_id, name, is_manual) values
  ('70000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000000',
   '60000000-0000-0000-0000-00000000000a', 'dish soap', true);
select public.set_item_placement('70000000-0000-0000-0000-000000000001', 'Household', '60000000-0000-0000-0000-00000000000a');
select results_eq(
  $$ select category, store_id from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'dish soap' $$,
  $$ values ('Household', '60000000-0000-0000-0000-00000000000a'::uuid) $$,
  'a manual item with no catalog row yet gets one inserted'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.set_item_placement('70000000-0000-0000-0000-000000000000', 'Other', null) $$,
  'P0002', null,
  'another household cannot move our item'
);
select is(
  (select count(*) from public.ingredient_catalog where household_id = '20000000-0000-0000-0000-000000000000'),
  0::bigint,
  'the other household got no catalog row from the failed attempt'
);

select * from finish();
rollback;
