-- P0-06 done condition: cross-household isolation for the foundation tables.
-- Run with `npm run test:db` against `supabase start`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- Two users, two households, one member each, one store each.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner');
insert into public.stores (household_id, name, is_default) values
  ('10000000-0000-0000-0000-000000000000', 'Winco A', true),
  ('20000000-0000-0000-0000-000000000000', 'Winco B', true);
insert into public.user_settings (user_id) values
  ('00000000-0000-0000-0000-00000000000b');

-- Act as user A through the authenticated role, the way PostgREST does.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;

select results_eq(
  $$ select name from public.households order by name $$,
  $$ values ('House A') $$,
  'A sees only their own household'
);
select results_eq(
  $$ select name from public.stores $$,
  $$ values ('Winco A') $$,
  'A sees only their own stores'
);
select is(
  (select count(*) from public.household_members),
  1::bigint,
  'A sees only their own membership row'
);
select is(
  (select count(*) from public.user_settings),
  0::bigint,
  'A cannot see B''s settings'
);

-- Writes across the boundary either affect zero rows or are rejected.
update public.stores set name = 'hacked' where household_id = '20000000-0000-0000-0000-000000000000';
select results_eq(
  $$ select count(*) from public.stores where name = 'hacked' $$,
  $$ values (0::bigint) $$,
  'A cannot update B''s store'
);
select throws_ok(
  $$ insert into public.stores (household_id, name) values ('20000000-0000-0000-0000-000000000000', 'Costco B') $$,
  '42501',
  null,
  'A cannot insert a store into B''s household'
);
delete from public.stores where household_id = '20000000-0000-0000-0000-000000000000';
select throws_ok(
  $$ insert into public.user_settings (user_id) values ('00000000-0000-0000-0000-00000000000b') $$,
  '42501',
  null,
  'A cannot write settings for B'
);
select throws_ok(
  $$ insert into public.household_members (household_id, user_id, role)
     values ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'member') $$,
  '42501',
  null,
  'A cannot add themself to B''s household'
);

-- Writes inside the boundary work.
insert into public.stores (household_id, name) values ('10000000-0000-0000-0000-000000000000', 'Costco A');
insert into public.user_settings (user_id, week_start_dow) values ('00000000-0000-0000-0000-00000000000a', 1);
select results_eq(
  $$ select name from public.stores order by name $$,
  $$ values ('Costco A'), ('Winco A') $$,
  'A can add a store to their own household'
);
select throws_ok(
  $$ update public.stores set is_default = true where name = 'Costco A' $$,
  '23505',
  null,
  'only one default store per household'
);

-- updated_at trigger and the unchanged B rows, checked as the owner again.
reset role;
select results_eq(
  $$ select name from public.stores where household_id = '20000000-0000-0000-0000-000000000000' $$,
  $$ values ('Winco B') $$,
  'B''s store survived A''s delete attempt'
);
-- now() is fixed for the whole transaction, so backdate first to see the trigger act.
update public.stores set updated_at = '2000-01-01' where name = 'Winco A';
update public.stores set name = 'Winco A2' where name = 'Winco A';
select is(
  (select updated_at from public.stores where name = 'Winco A2'),
  now(),
  'updated_at is set by the trigger on update'
);

select * from finish();
rollback;
