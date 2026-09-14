-- P2-02: move_plan_recipe renumbers the source and target lists.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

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
  ('30000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-13');
insert into public.recipes (id, household_id) values
  ('50000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000');
-- Tuesday (2): a, b, c with gappy positions. Thursday (4): x, y. Unscheduled: u.
insert into public.plan_recipes (id, plan_id, recipe_id, day, position) values
  ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 2, 0),
  ('00000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 2, 3),
  ('00000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 2, 7),
  ('00000000-0000-0000-0000-0000000000f1', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 4, 0),
  ('00000000-0000-0000-0000-0000000000f2', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 4, 1),
  ('00000000-0000-0000-0000-0000000000e1', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', null, 0);
update public.plan_days set has_meal = false
where plan_id = '30000000-0000-0000-0000-000000000000' and day = 5;

-- Short labels for the assertions.
create temp view cards as
select right(id::text, 2) as label, day, position from public.plan_recipes
where plan_id = '30000000-0000-0000-0000-000000000000';
grant select on cards to authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ select public.move_plan_recipe('00000000-0000-0000-0000-00000000000c', 2::smallint, 0) $$,
  'move within a day'
);
select results_eq(
  $$ select label, position from cards where day = 2 order by position $$,
  $$ values ('0c', 0), ('0a', 1), ('0b', 2) $$,
  'move within a day renumbers positions 0..n with no gaps'
);

select public.move_plan_recipe('00000000-0000-0000-0000-00000000000a', 4::smallint, 1);
select results_eq(
  $$ select label, day, position from cards where day in (2, 4) order by day, position $$,
  $$ values ('0c', 2::smallint, 0), ('0b', 2::smallint, 1),
            ('f1', 4::smallint, 0), ('0a', 4::smallint, 1), ('f2', 4::smallint, 2) $$,
  'move from Tuesday to Thursday at index 1 shifts Thursday down and closes the Tuesday gap'
);

select public.move_plan_recipe('00000000-0000-0000-0000-0000000000f2', null, 2147483647);
select results_eq(
  $$ select label, position from cards where day is null order by position $$,
  $$ values ('e1', 0), ('f2', 1) $$,
  'an index past the end appends to Unscheduled'
);

select public.move_plan_recipe('00000000-0000-0000-0000-0000000000e1', 6::smallint, -3);
select results_eq(
  $$ select label, day, position from cards where day is null or day = 6 order by day nulls first, position $$,
  $$ values ('f2', null::smallint, 0), ('e1', 6::smallint, 0) $$,
  'out of Unscheduled onto an empty day; a negative index is the top'
);

select throws_ok(
  $$ select public.move_plan_recipe('00000000-0000-0000-0000-0000000000e1', 5::smallint, 0) $$,
  '22023', null,
  'a card cannot be dropped on an off day'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.move_plan_recipe('00000000-0000-0000-0000-00000000000b', 4::smallint, 0) $$,
  'P0002', null,
  'another household cannot move our cards'
);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select results_eq(
  $$ select label, position from cards where day = 2 order by position $$,
  $$ values ('0c', 0), ('0b', 1) $$,
  'and nothing moved'
);

select * from finish();
rollback;
