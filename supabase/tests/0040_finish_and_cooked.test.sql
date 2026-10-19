-- #133: finish_cooking carries cards into next week's Unscheduled, counts the
-- recipes that stayed once, and is a no-op the second time. finish_plan no
-- longer touches cooked stats (covered in 0016's test).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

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
insert into ids select 'soup', recipe_id from public.save_recipe_version(
  'original', '{"title":"Soup","servings":4}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000');

-- This week: chili Monday and Thursday, tacos Tuesday at 2x, soup Unscheduled.
insert into ids select 'chili_mon', public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-13', 1, 1::smallint);
insert into ids select 'chili_thu', public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-13', 1, 4::smallint);
insert into ids select 'tacos_tue', public.add_recipe_to_week((select id from ids where label = 'tacos'), null, '2026-09-13', 2, 2::smallint);
insert into ids select 'soup_card', public.add_recipe_to_week((select id from ids where label = 'soup'), null, '2026-09-13', 1);
insert into ids select 'plan', id from public.plans where week_start = '2026-09-13';

-- Next week already has soup in Unscheduled, at position 0.
select public.add_recipe_to_week((select id from ids where label = 'soup'), null, '2026-09-20', 1);

select throws_ok(
  format($$ select public.finish_cooking(%L, '[{"plan_recipe_id":"30000000-0000-0000-0000-000000000009"}]') $$,
         (select id from ids where label = 'plan')),
  'P0002', null,
  'a card that is not on the plan is refused'
);
select is(
  (select cooked_at from public.plans where id = (select id from ids where label = 'plan')),
  null,
  'a refused call writes nothing'
);

-- Move one chili card (ingredients already bought) and tacos (add them again).
-- Tacos is listed twice with different answers: it moves once, and "add
-- again" wins.
select is(
  public.finish_cooking((select id from ids where label = 'plan'), jsonb_build_array(
    jsonb_build_object('plan_recipe_id', (select id from ids where label = 'chili_thu'), 'add_ingredients', false),
    jsonb_build_object('plan_recipe_id', (select id from ids where label = 'tacos_tue'), 'add_ingredients', false),
    jsonb_build_object('plan_recipe_id', (select id from ids where label = 'tacos_tue'), 'add_ingredients', true))),
  (select id from public.plans where week_start = '2026-09-20'),
  'returns next week''s plan'
);
select is(
  public.finish_cooking((select id from ids where label = 'plan'), jsonb_build_array(
    jsonb_build_object('plan_recipe_id', (select id from ids where label = 'chili_mon')))),
  null,
  'a second call returns null'
);

select isnt(
  (select cooked_at from public.plans where id = (select id from ids where label = 'plan')),
  null,
  'the week is marked cooked'
);
select results_eq(
  $$ select pr.id from public.plan_recipes pr join ids on ids.id = pr.id
     where pr.plan_id = (select id from ids where label = 'plan') order by ids.label $$,
  $$ select id from ids where label in ('chili_mon', 'soup_card') order by label $$,
  'moved cards leave this week; the second call moved nothing'
);
select results_eq(
  $$ select r.title, pr.day, pr.position, pr.servings_multiplier, pr.ingredients_bought
     from public.plan_recipes pr
     join public.plans p on p.id = pr.plan_id
     join public.recipe_versions r on r.recipe_id = pr.recipe_id and r.kind = 'original'
     where p.week_start = '2026-09-20' order by pr.position $$,
  $$ values ('Soup', null::smallint, 0, 1::numeric, false),
            ('Tacos', null, 1, 2, false),
            ('Chili', null, 2, 1, true) $$,
  'moved cards land after next week''s Unscheduled, in plan order, keeping servings, flagged when bought'
);
select results_eq(
  $$ select v.title, r.cooked_count from public.recipes r join ids on ids.id = r.id
     join public.recipe_versions v on v.recipe_id = r.id and v.kind = 'original' order by v.title $$,
  $$ values ('Chili', 1), ('Soup', 1), ('Tacos', 0) $$,
  'recipes that stayed count once (chili stayed on Monday); a recipe moved off entirely does not'
);
select is(
  (select last_cooked_at is not null from public.recipes where id = (select id from ids where label = 'chili')),
  true,
  'last_cooked_at is set on a counted recipe'
);

-- Nothing to move: only the stats and cooked_at.
insert into public.plans (id, household_id, week_start)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', '2026-10-04');
select is(
  public.finish_cooking('30000000-0000-0000-0000-000000000001', '[]'),
  null,
  'no moves: returns null and creates no next week'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.finish_cooking('30000000-0000-0000-0000-000000000001', '[]') $$,
  'P0002', null,
  'another household cannot finish our week'
);

select * from finish();
rollback;
