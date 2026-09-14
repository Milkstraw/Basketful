-- P2-01, P2-03, P2-04: add to a day, day toggles, copy last week.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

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
insert into ids select 'salad', recipe_id from public.save_recipe_version(
  'original', '{"title":"Salad","servings":2}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000');

-- Last week: chili and tacos on Tuesday (day 2), salad unscheduled, Friday off.
insert into ids select 'pr', public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-06', 1, 2::smallint);
insert into ids select 'pr', public.add_recipe_to_week((select id from ids where label = 'tacos'), null, '2026-09-06', 2, 2::smallint);
insert into ids select 'pr', public.add_recipe_to_week((select id from ids where label = 'salad'), null, '2026-09-06', 1);
insert into ids select 'plan', public.set_plan_day('10000000-0000-0000-0000-000000000000', '2026-09-06', 5::smallint, false, ' Eating out ');
insert into public.plan_items (plan_id, name, is_manual, is_checked)
select id, 'dish soap', true, true from public.plans where week_start = '2026-09-06';
insert into public.plan_items (plan_id, name)
select id, 'onion' from public.plans where week_start = '2026-09-06';

select results_eq(
  $$ select v.title, pr.day, pr.position from public.plan_recipes pr
     join public.recipe_versions v on v.recipe_id = pr.recipe_id
     order by pr.day nulls last, pr.position $$,
  $$ values ('Chili', 2::smallint, 0), ('Tacos', 2::smallint, 1), ('Salad', null::smallint, 0) $$,
  'recipes land on their day in order; no day means Unscheduled'
);
select results_eq(
  $$ select has_meal, note from public.plan_days d join public.plans p on p.id = d.plan_id
     where p.week_start = '2026-09-06' and d.day = 5 $$,
  $$ values (false, 'Eating out') $$,
  'a day can be turned off with a trimmed note'
);
select throws_ok(
  $$ select public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-06', 1, 5::smallint) $$,
  '22023', null,
  'a recipe cannot be added to an off day'
);

-- Turning Tuesday off moves both its recipes after the salad, in order.
insert into ids select 'plan', public.set_plan_day('10000000-0000-0000-0000-000000000000', '2026-09-06', 2::smallint, false, null);
select results_eq(
  $$ select v.title, pr.day, pr.position from public.plan_recipes pr
     join public.recipe_versions v on v.recipe_id = pr.recipe_id
     order by pr.position $$,
  $$ values ('Salad', null::smallint, 0), ('Chili', null::smallint, 1), ('Tacos', null::smallint, 2) $$,
  'toggling a day off moves its recipes to Unscheduled, appended in order'
);
insert into ids select 'plan', public.set_plan_day('10000000-0000-0000-0000-000000000000', '2026-09-06', 2::smallint, true, null);
select is(
  (select has_meal from public.plan_days d join public.plans p on p.id = d.plan_id
   where p.week_start = '2026-09-06' and d.day = 2),
  true,
  'and back on'
);
update public.plan_recipes set day = 2, position = 0
where recipe_id = (select id from ids where label = 'tacos');

insert into ids select 'plan', public.set_plan_day(
  '10000000-0000-0000-0000-000000000000', '2026-09-27', 0::smallint, false, null);
select is(
  (select count(*) from public.plan_days d join public.plans p on p.id = d.plan_id
   where p.week_start = '2026-09-27'),
  7::bigint,
  'setting a day on a week with no plan creates the plan and its days'
);

-- Copy into the next week.
select lives_ok(
  $$ select public.copy_last_week('10000000-0000-0000-0000-000000000000', '2026-09-13') $$,
  'copy last week into an empty week'
);
select results_eq(
  $$ select v.title, pr.day, pr.position, pr.servings_multiplier from public.plan_recipes pr
     join public.plans p on p.id = pr.plan_id
     join public.recipe_versions v on v.recipe_id = pr.recipe_id
     where p.week_start = '2026-09-13'
     order by pr.day nulls last, pr.position, v.title $$,
  $$ select v.title, pr.day, pr.position, pr.servings_multiplier from public.plan_recipes pr
     join public.plans p on p.id = pr.plan_id
     join public.recipe_versions v on v.recipe_id = pr.recipe_id
     where p.week_start = '2026-09-06'
     order by pr.day nulls last, pr.position, v.title $$,
  'copy reproduces days, positions, and servings'
);
select results_eq(
  $$ select d.day, d.has_meal, d.note from public.plan_days d join public.plans p on p.id = d.plan_id
     where p.week_start = '2026-09-13' and not d.has_meal $$,
  $$ values (5::smallint, false, 'Eating out') $$,
  'copy reproduces off days and their notes'
);
select results_eq(
  $$ select i.name, i.is_manual, i.is_checked from public.plan_items i join public.plans p on p.id = i.plan_id
     where p.week_start = '2026-09-13' $$,
  $$ values ('dish soap', true, false) $$,
  'copy brings manual items only, unchecked'
);
select throws_ok(
  $$ select public.copy_last_week('10000000-0000-0000-0000-000000000000', '2026-09-13') $$,
  'BF409', null,
  'copy refuses a week that already has recipes'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.set_plan_day('10000000-0000-0000-0000-000000000000', '2026-10-04', 0::smallint, false, null) $$,
  '42501', null,
  'another household cannot create or change our plan'
);

select * from finish();
rollback;
