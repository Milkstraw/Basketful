-- P3-02: move_store, set_default_store, delete_store (spec 4.8, 7 Settings).
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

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
  ('60000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000000', 'Costco', 1, false),
  ('60000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000000', 'Trader Joes', 2, false),
  ('60000000-0000-0000-0000-00000000000d', '20000000-0000-0000-0000-000000000000', 'Safeway', 0, true);

insert into public.plans (id, household_id, week_start) values
  ('70000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', '2026-09-13');
insert into public.plan_items (plan_id, store_id, name, is_checked, is_manual) values
  ('70000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-00000000000a', 'paper towels', true, true),
  ('70000000-0000-0000-0000-00000000000a', '60000000-0000-0000-0000-00000000000c', 'dried mango', false, false);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- move_store
select lives_ok(
  $$ select public.move_store('60000000-0000-0000-0000-00000000000b', 'up') $$,
  'Costco moves up'
);
select results_eq(
  $$ select name from public.stores where household_id = '10000000-0000-0000-0000-000000000000' order by position $$,
  $$ values ('Costco'), ('Winco'), ('Trader Joes') $$,
  'Costco and Winco swapped positions'
);
select lives_ok(
  $$ select public.move_store('60000000-0000-0000-0000-00000000000b', 'up') $$,
  'moving the first store up is a no-op, not an error'
);
select results_eq(
  $$ select name from public.stores where household_id = '10000000-0000-0000-0000-000000000000' order by position $$,
  $$ values ('Costco'), ('Winco'), ('Trader Joes') $$,
  'order unchanged by the no-op'
);

-- set_default_store
select lives_ok(
  $$ select public.set_default_store('60000000-0000-0000-0000-00000000000c') $$,
  'Trader Joes becomes default'
);
select results_eq(
  $$ select name from public.stores
     where household_id = '10000000-0000-0000-0000-000000000000' and is_default $$,
  $$ values ('Trader Joes') $$,
  'exactly one default remains, and it is the new one'
);

-- delete_store: deleting a non-default store closes the position gap.
select lives_ok(
  $$ select public.delete_store('60000000-0000-0000-0000-00000000000a') $$,
  'Winco (position 1 after the swap) is deleted'
);
select results_eq(
  $$ select name, position from public.stores
     where household_id = '10000000-0000-0000-0000-000000000000' order by position $$,
  $$ values ('Costco', 0), ('Trader Joes', 1) $$,
  'positions renumber with no gap'
);
select results_eq(
  $$ select s.name, i.is_checked from public.plan_items i join public.stores s on s.id = i.store_id
     where i.name = 'paper towels' $$,
  $$ values ('Trader Joes', true) $$,
  'a deleted store''s list rows move to the default, still checked'
);

-- delete_store: deleting the default reassigns it to the lowest position left.
select lives_ok(
  $$ select public.delete_store('60000000-0000-0000-0000-00000000000c') $$,
  'the default store (Trader Joes) is deleted'
);
select results_eq(
  $$ select name from public.stores
     where household_id = '10000000-0000-0000-0000-000000000000' and is_default $$,
  $$ values ('Costco') $$,
  'the remaining store becomes the default'
);
select results_eq(
  $$ select s.name from public.plan_items i join public.stores s on s.id = i.store_id order by i.name $$,
  $$ values ('Costco'), ('Costco') $$,
  'deleting the default moves its rows to the store that becomes default'
);

-- delete_store: the last store cannot be removed.
select throws_ok(
  $$ select public.delete_store('60000000-0000-0000-0000-00000000000b') $$,
  '23514', null,
  'the only remaining store cannot be deleted'
);

-- Cross-household denial.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.move_store('60000000-0000-0000-0000-00000000000b', 'up') $$,
  'P0002', null,
  'another household cannot move our store'
);
select throws_ok(
  $$ select public.set_default_store('60000000-0000-0000-0000-00000000000b') $$,
  'P0002', null,
  'another household cannot set our default store'
);
select throws_ok(
  $$ select public.delete_store('60000000-0000-0000-0000-00000000000b') $$,
  'P0002', null,
  'another household cannot delete our store'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select results_eq(
  $$ select name from public.stores where household_id = '10000000-0000-0000-0000-000000000000' order by position $$,
  $$ values ('Costco') $$,
  'and nothing changed'
);

select * from finish();
rollback;
