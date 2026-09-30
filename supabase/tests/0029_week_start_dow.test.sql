-- Changing the week start day moves the household's plans onto the new grid.
-- Spec: docs/specs/FIX-week-start-dow-shifts-plans.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com'),
  ('00000000-0000-0000-0000-0000000000c1', 'c1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
-- Sundays: the default grid.
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-13'),
  ('31000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-20'),
  ('40000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', '2026-09-13');
insert into public.recipes (id, household_id) values
  ('50000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000'),
  ('60000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000');
insert into public.plan_recipes (id, plan_id, recipe_id, day, position) values
  ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 2, 0),
  ('00000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-000000000000', '50000000-0000-0000-0000-000000000000', 4, 1);
update public.plan_days set has_meal = false, note = 'Eating out'
where plan_id = '30000000-0000-0000-0000-000000000000' and day = 5;

-- anon cannot call it at all.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok(
  $$select public.set_week_start_dow(1::smallint)$$,
  '42501',
  null,
  'anon is refused execute'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- A day outside 0-6 is refused and changes nothing.
select throws_ok(
  $$select public.set_week_start_dow(9::smallint)$$,
  '22023',
  null,
  'a day outside 0 to 6 raises 22023'
);

select is(
  (select public.set_week_start_dow(1::smallint)),
  2,
  'both of the household''s plans moved, and only that household''s'
);

select is(
  (select week_start from public.plans where id = '30000000-0000-0000-0000-000000000000'),
  '2026-09-07'::date,
  'the Sep 13 plan lands on the Monday of the week containing it'
);
select is(
  (select week_start from public.plans where id = '31000000-0000-0000-0000-000000000000'),
  '2026-09-14'::date,
  'the Sep 20 plan moves by the same six days'
);

-- The shape is untouched: same day offsets, same order, same note.
select results_eq(
  $$select day, position from public.plan_recipes
    where plan_id = '30000000-0000-0000-0000-000000000000' order by day$$,
  $$values (2::smallint, 0), (4::smallint, 1)$$,
  'day offsets and positions are unchanged'
);
select is(
  (select note from public.plan_days
   where plan_id = '30000000-0000-0000-0000-000000000000' and day = 5),
  'Eating out',
  'the night off keeps its note and its day'
);

-- Read as a privileged role: RLS would hide House B from a1 and the NULL
-- would look like a pass for the wrong reason.
reset role;
select is(
  (select week_start from public.plans where id = '40000000-0000-0000-0000-000000000000'),
  '2026-09-13'::date,
  'the other household is not touched'
);
set local role authenticated;

select is(
  (select week_start_dow from public.user_settings
   where user_id = '00000000-0000-0000-0000-0000000000a1'),
  1::smallint,
  'the setting itself is saved'
);

-- Idempotent: already on the grid, so nothing moves.
select is(
  (select public.set_week_start_dow(1::smallint)),
  0,
  'choosing the same day again moves nothing'
);

-- A plan already sitting on the target week is left alone rather than colliding.
insert into public.plans (id, household_id, week_start) values
  ('32000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-24');
select is(
  (select public.set_week_start_dow(4::smallint)),
  2,
  'the two movable plans move; the one whose target is taken is skipped'
);

-- A member of no household still gets the setting saved.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select public.set_week_start_dow(3::smallint)),
  0,
  'no household is not an error'
);

select * from finish();
rollback;
