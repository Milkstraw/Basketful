-- P1-12: "Add to this week" creates the week's plan on demand and appends the
-- recipe to Unscheduled, in one call.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');

create temp table ids (label text, id uuid);
grant all on ids to authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into ids select 'chili', recipe_id from public.save_recipe_version(
  'original', '{"title":"Chili","servings":4}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000');
insert into ids select 'tacos', recipe_id from public.save_recipe_version(
  'original', '{"title":"Tacos","servings":2}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000');

select lives_ok(
  $$ insert into ids select 'pr1', public.add_recipe_to_week(
       (select id from ids where label = 'chili'), null, '2026-09-13', 1) $$,
  'a member adds a recipe to a week with no plan yet'
);
select results_eq(
  $$ select p.household_id, p.status, (select count(*) from public.plan_days d where d.plan_id = p.id)
     from public.plans p where p.week_start = '2026-09-13' $$,
  $$ values ('10000000-0000-0000-0000-000000000000'::uuid, 'planning', 7::bigint) $$,
  'the plan is created for the recipe household, with its seven days'
);

select lives_ok(
  $$ insert into ids select 'pr2', public.add_recipe_to_week(
       (select id from ids where label = 'tacos'), null, '2026-09-13', 2) $$,
  'a second recipe goes into the same week'
);
select results_eq(
  $$ select r.title, pr.day, pr.position, pr.servings_multiplier
     from public.plan_recipes pr
     join public.recipe_versions r on r.recipe_id = pr.recipe_id and r.kind = 'original'
     order by pr.position $$,
  $$ values ('Chili', null::smallint, 0, 1::numeric), ('Tacos', null::smallint, 1, 2::numeric) $$,
  'both land in Unscheduled, appended in order, with their multipliers'
);
select is(
  (select count(*) from public.plans where household_id = '10000000-0000-0000-0000-000000000000'),
  1::bigint,
  'no second plan for the same week'
);

select throws_ok(
  $$ select public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-13', 0) $$,
  '23514',
  null,
  'a multiplier must be positive'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-13', 1) $$,
  'P0002',
  null,
  'another household cannot add our recipe to a plan'
);

select * from finish();
rollback;
