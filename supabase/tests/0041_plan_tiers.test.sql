-- #146: free and premium plans. Own fixtures only: households F (free,
-- member a), I (free, member b, for imports), P (premium, member p).
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000014a1', 'plan-a@example.com'),
  ('00000000-0000-0000-0000-0000000014a2', 'plan-a2@example.com'),
  ('00000000-0000-0000-0000-0000000014a3', 'plan-a3@example.com'),
  ('00000000-0000-0000-0000-0000000014b1', 'plan-b@example.com'),
  ('00000000-0000-0000-0000-0000000014c1', 'plan-c@example.com'),
  ('00000000-0000-0000-0000-0000000014d1', 'plan-admin@example.com'),
  ('00000000-0000-0000-0000-0000000014e1', 'plan-p@example.com');
insert into public.households (id, name) values
  ('14000000-0000-0000-0000-00000000000f', 'Free House'),
  ('14000000-0000-0000-0000-00000000000e', 'Import House'),
  ('14000000-0000-0000-0000-00000000000a', 'Premium House');
insert into public.household_members (household_id, user_id, role) values
  ('14000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000014a1', 'owner'),
  ('14000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-0000000014b1', 'owner'),
  ('14000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000014e1', 'owner');
update public.account_approvals set approved_at = now()
where user_id = '00000000-0000-0000-0000-0000000014c1';
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000014d1');

-- A curated recipe to add at the limit.
insert into public.recipes (id, household_id) values ('14000000-0000-0000-0000-0000000000c0', null);
insert into public.recipe_versions (recipe_id, kind, title) values
  ('14000000-0000-0000-0000-0000000000c0', 'original', 'Curated Soup');

select is((select plan from public.households where id = '14000000-0000-0000-0000-00000000000f'),
  'premium', 'a household that existed before the migration is premium');

update public.households set plan = 'free'
where id in ('14000000-0000-0000-0000-00000000000f', '14000000-0000-0000-0000-00000000000e');

-- Members: the second is fine, the third is refused.
select lives_ok($$ insert into public.household_members (household_id, user_id, role) values
  ('14000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000014a2', 'member') $$,
  'a free household takes a second member');
select throws_ok($$ insert into public.household_members (household_id, user_id, role) values
  ('14000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000014a3', 'member') $$,
  'BF402', 'The free plan has 2 members per household.', 'a third member is refused on free');

-- As member a of the free house.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a1","role":"authenticated"}', true);
set local role authenticated;

select throws_ok($$ update public.households set plan = 'premium' where id = '14000000-0000-0000-0000-00000000000f' $$,
  '42501', null, 'a member cannot change the plan');
select throws_ok($$ select public.admin_set_plan('14000000-0000-0000-0000-00000000000f', 'premium') $$,
  '42501', null, 'a member cannot call admin_set_plan');
select lives_ok($$ update public.households set name = 'Free Home' where id = '14000000-0000-0000-0000-00000000000f' $$,
  'a member can still rename the household');

-- Stores.
insert into public.stores (household_id, name, position) values
  ('14000000-0000-0000-0000-00000000000f', 'One', 0),
  ('14000000-0000-0000-0000-00000000000f', 'Two', 1);
select throws_ok($$ insert into public.stores (household_id, name, position) values
  ('14000000-0000-0000-0000-00000000000f', 'Three', 2) $$,
  'BF402', 'The free plan has 2 stores. See Settings > Plan.', 'a third store is refused on free');

-- Recipes: 20 fit, the 21st does not.
create temp table ids (label text, id uuid);
grant all on ids to authenticated;
insert into ids select 'r' || n, (public.save_recipe_version(
  'original', jsonb_build_object('title', 'Recipe ' || n), '[]',
  p_household_id => '14000000-0000-0000-0000-00000000000f')).recipe_id
from generate_series(1, 20) n;

select is((public.household_plan('14000000-0000-0000-0000-00000000000f') -> 'usage' ->> 'recipes')::int, 20,
  'household_plan counts the recipes');
select throws_ok($$ select public.save_recipe_version('original', '{"title":"One too many"}', '[]',
  p_household_id => '14000000-0000-0000-0000-00000000000f') $$,
  'BF402', 'The free plan holds 20 recipes. Archive one to make room, or see Settings > Plan.',
  'the 21st recipe is refused on free');
select lives_ok(format($$ select public.save_recipe_version('variant', '{"title":"Recipe 1, ours"}', '[]',
  p_recipe_id => %L) $$, (select id from ids where label = 'r1')),
  'a version of an existing recipe still saves at the limit');

-- Curated recipes are not counted.
select lives_ok($$ insert into ids select 'curated', public.add_curated_recipe(
  '14000000-0000-0000-0000-0000000000c0', '14000000-0000-0000-0000-00000000000f') $$,
  'a curated recipe is added at the limit');
select ok((select is_curated from public.recipes where id = (select id from ids where label = 'curated')),
  'the copy is marked curated');
select is((public.household_plan('14000000-0000-0000-0000-00000000000f') -> 'usage' ->> 'recipes')::int, 20,
  'the curated copy is not counted');
update public.recipes set is_curated = true where id = (select id from ids where label = 'r2');
select ok(not (select is_curated from public.recipes where id = (select id from ids where label = 'r2')),
  'a client cannot mark its own recipe curated');
select throws_ok($$ insert into public.recipes (household_id, is_curated) values
  ('14000000-0000-0000-0000-00000000000f', true) $$,
  'BF402', null, 'a direct insert claiming curated is still counted');

-- Archive frees a place; unarchiving past the limit is refused.
update public.recipes set is_archived = true where id = (select id from ids where label = 'r3');
select lives_ok($$ select public.save_recipe_version('original', '{"title":"Into the gap"}', '[]',
  p_household_id => '14000000-0000-0000-0000-00000000000f') $$,
  'archiving one makes room for another');
select throws_ok(format($$ update public.recipes set is_archived = false where id = %L $$,
  (select id from ids where label = 'r3')),
  'BF402', null, 'unarchiving past the limit is refused');

-- Imports, as member b of the import house.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014b1","role":"authenticated"}', true);
set local role authenticated;

insert into ids select 'i' || n, (public.save_recipe_version(
  'original', jsonb_build_object('title', 'Import ' || n), '[]',
  p_household_id => '14000000-0000-0000-0000-00000000000e',
  p_recipe => jsonb_build_object('imported_at', now(), 'import_snapshot', '{}'::jsonb))).recipe_id
from generate_series(1, 5) n;
select is((public.household_plan('14000000-0000-0000-0000-00000000000e') -> 'usage' ->> 'imports')::int, 5,
  'each saved import is counted');
select throws_ok($$ select public.save_recipe_version('original', '{"title":"Import 6"}', '[]',
  p_household_id => '14000000-0000-0000-0000-00000000000e',
  p_recipe => jsonb_build_object('imported_at', now(), 'import_snapshot', '{}'::jsonb)) $$,
  'BF402', 'The free plan includes 5 imports a month, and this month''s are used. See Settings > Plan.',
  'the sixth import of the month is refused on free');
delete from public.recipes where id = (select id from ids where label = 'i1');
select is((public.household_plan('14000000-0000-0000-0000-00000000000e') -> 'usage' ->> 'imports')::int, 5,
  'deleting an imported recipe does not give the import back');
select lives_ok($$ select public.save_recipe_version('original', '{"title":"By hand"}', '[]',
  p_household_id => '14000000-0000-0000-0000-00000000000e') $$,
  'a recipe made by hand still saves after the imports are used');
-- No update policy: a member's update matches nothing.
update public.household_imports set count = 0;
select is((public.household_plan('14000000-0000-0000-0000-00000000000e') -> 'usage' ->> 'imports')::int, 5,
  'the count survives a member''s update');
select is(public.household_plan('14000000-0000-0000-0000-00000000000f'), null,
  'another household''s plan reads as null');

-- Premium: no limits.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014e1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.stores (household_id, name, position) values
  ('14000000-0000-0000-0000-00000000000a', 'One', 0), ('14000000-0000-0000-0000-00000000000a', 'Two', 1),
  ('14000000-0000-0000-0000-00000000000a', 'Three', 2) $$,
  'a premium household has no store limit');

-- A household made for a person starts free.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014c1","role":"authenticated"}', true);
set local role authenticated;
select public.create_household('Plan Test New Home');
reset role;
select is((select plan from public.households where name = 'Plan Test New Home'),
  'free', 'create_household makes a free household');

-- A settings restore over a limit is refused whole: three stores on free.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014c1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  format($$ select public.import_household(%L, '{"format":"basketful-export","version":"2",
    "stores":[{"id":"s1","name":"One"},{"id":"s2","name":"Two"},{"id":"s3","name":"Three"}],
    "tags":[],"recipes":[],"recipe_versions":[],"recipe_ingredients":[],"recipe_tags":[],
    "ingredient_catalog":[],"plans":[],"plan_days":[],"plan_recipes":[],"plan_items":[]}') $$,
    (select id from public.households where name = 'Plan Test New Home')),
  'BF402', null, 'a restore past the store limit is refused');
reset role;
select is((select count(*) from public.stores s join public.households h on h.id = s.household_id
           where h.name = 'Plan Test New Home'),
  1::bigint, 'the refused restore changed nothing');

-- The admin sets the plan, and it is logged.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014d1","role":"authenticated"}', true);
set local role authenticated;
select public.admin_set_plan('14000000-0000-0000-0000-00000000000f', 'premium');
reset role;
select is((select plan from public.households where id = '14000000-0000-0000-0000-00000000000f'),
  'premium', 'admin_set_plan changes the plan');
select is((select detail from public.admin_audit_log
           where action = 'set_plan' and target_household_id = '14000000-0000-0000-0000-00000000000f'),
  '{"to": "premium", "from": "free"}'::jsonb, 'the change is in the admin log');

select * from finish();
rollback;
