-- P3-10: a drop on an off night turns it on; two cards trade places.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-13'),
  ('40000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', '2026-09-13');
insert into public.recipes (id, household_id) values
  ('50000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000'),
  ('60000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000');
-- Tuesday (2): a. Thursday (4): b. Unscheduled: u1, u2. Friday (5) is off.
insert into public.plan_recipes (id, plan_id, recipe_id, day, position) values
  ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 2, 0),
  ('00000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 4, 0),
  ('00000000-0000-0000-0000-0000000000e1', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', null, 0),
  ('00000000-0000-0000-0000-0000000000e2', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', null, 1),
  ('00000000-0000-0000-0000-0000000000c1', '40000000-0000-0000-0000-000000000000', '60000000-0000-0000-0000-000000000000', 1, 0);
update public.plan_days set has_meal = false, note = 'Eating out'
where plan_id = '30000000-0000-0000-0000-000000000000' and day = 5;

create temp view cards as
select right(id::text, 2) as label, day, position from public.plan_recipes
where plan_id = '30000000-0000-0000-0000-000000000000';
grant select on cards to authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- A drop on an off night, without asking for it, is still refused.
select throws_ok(
  $$ select public.move_plan_recipe('00000000-0000-0000-0000-0000000000e1', 5::smallint, 0) $$,
  '22023', null,
  'an off night still refuses a card when the caller does not mean to turn it on'
);

select lives_ok(
  $$ select public.move_plan_recipe('00000000-0000-0000-0000-0000000000e1', 5::smallint, 0, true) $$,
  'a drop that turns the night on is allowed'
);
select results_eq(
  $$ select has_meal, note from public.plan_days
     where plan_id = '30000000-0000-0000-0000-000000000000' and day = 5 $$,
  $$ values (true, null::text) $$,
  'the night is on and its note is gone'
);
select results_eq(
  $$ select label, position from cards where day = 5 $$,
  $$ values ('e1', 0) $$,
  'and the card is on it'
);

-- Tuesday's card and Thursday's card trade places.
select public.swap_plan_recipes(
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
select results_eq(
  $$ select label, day, position from cards where day in (2, 4) order by day $$,
  $$ values ('0b', 2::smallint, 0), ('0a', 4::smallint, 0) $$,
  'two day cards trade places'
);

-- Swapping with Unscheduled sends the day card to the slot the other one held.
-- e1's move to Friday renumbered the tray, so e2 held position 0.
select public.swap_plan_recipes(
  '00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000000b');
select results_eq(
  $$ select label, day, position from cards where day = 2 or day is null order by day nulls last, position $$,
  $$ values ('e2', 2::smallint, 0), ('0b', null::smallint, 0) $$,
  'a swap with an Unscheduled card sends the day card to that slot'
);

select throws_ok(
  $$ select public.swap_plan_recipes(
       '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1') $$,
  'P0002', null,
  'a card in another household is not there to swap with'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.swap_plan_recipes(
       '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000e1') $$,
  'P0002', null,
  'another household cannot swap our cards'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select results_eq(
  $$ select label, day from cards where day = 4 $$,
  $$ values ('0a', 4::smallint) $$,
  'and nothing moved'
);

select * from finish();
rollback;
