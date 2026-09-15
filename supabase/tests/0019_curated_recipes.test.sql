-- P3-09: curated Basketful recipes are readable by members of any household,
-- writable by no authenticated user (recipes, versions, ingredients, and
-- recipe_tags; insert, update, and delete each), and "Add to our library"
-- copies one into a household as a normal, editable recipe while the global
-- rows stay byte-identical.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B'),
  ('30000000-0000-0000-0000-000000000000', 'House C');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('30000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
-- B has a recipe of its own.
insert into public.recipes (id, household_id) values
  ('b0000000-0000-0000-0000-00000000000e', '20000000-0000-0000-0000-000000000000');
insert into public.recipe_versions (id, recipe_id, kind, title) values
  ('b0000000-0000-0000-0000-00000000000d', 'b0000000-0000-0000-0000-00000000000e', 'original', 'B soup');

-- Every global row, serialized, so "unchanged" means byte-identical.
create function pg_temp.global_snapshot() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(r)::text, '|' order by r.id)
       from public.recipes r where r.household_id is null),
    (select string_agg(to_jsonb(v)::text, '|' order by v.id)
       from public.recipe_versions v join public.recipes r on r.id = v.recipe_id
      where r.household_id is null),
    (select string_agg(to_jsonb(i)::text, '|' order by i.id)
       from public.recipe_ingredients i
       join public.recipe_versions v on v.id = i.version_id
       join public.recipes r on r.id = v.recipe_id
      where r.household_id is null),
    (select string_agg(to_jsonb(t)::text, '|' order by t.recipe_id, t.tag_id)
       from public.recipe_tags t join public.recipes r on r.id = t.recipe_id
      where r.household_id is null)
  ))
$$;

-- Global counts and ids, read as the owner.
create temp table expected as
select
  (select count(*) from public.recipes where household_id is null) as recipes,
  (select count(*) from public.recipe_versions v join public.recipes r on r.id = v.recipe_id
    where r.household_id is null) as versions,
  (select count(*) from public.recipe_ingredients i
     join public.recipe_versions v on v.id = i.version_id
     join public.recipes r on r.id = v.recipe_id where r.household_id is null) as ingredients,
  (select count(*) from public.recipe_tags t join public.recipes r on r.id = t.recipe_id
    where r.household_id is null) as tags,
  md5('basketful-recipe:weeknight-beef-chili')::uuid as chili,
  md5('basketful-version:weeknight-beef-chili')::uuid as chili_version,
  (select count(*) from public.recipe_ingredients
    where version_id = md5('basketful-version:weeknight-beef-chili')::uuid) as chili_ingredients,
  (select count(*) from public.recipe_tags
    where recipe_id = md5('basketful-recipe:weeknight-beef-chili')::uuid) as chili_tags,
  pg_temp.global_snapshot() as snapshot;
create temp table ids (label text, id uuid);
grant select on expected to authenticated;
grant all on ids to authenticated;

select cmp_ok((select recipes from expected), '>=', 8::bigint, 'the seed has a curated set');
select cmp_ok((select chili_ingredients from expected), '>', 0::bigint, 'curated recipes have ingredients');
select is((select chili_tags from expected), 5::bigint, 'curated tags resolve by slug');

-- Row count of a write statement, so a write RLS filters to nothing can be asserted.
create function pg_temp.affected(sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute sql;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Readable by a member of household B ...
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.recipes where household_id is null),
  (select recipes from expected), 'B reads every global recipe');
select is((select count(*) from public.recipe_versions v join public.recipes r on r.id = v.recipe_id
  where r.household_id is null), (select versions from expected), 'B reads their versions');
select is((select count(*) from public.recipe_ingredients i
  join public.recipe_versions v on v.id = i.version_id
  join public.recipes r on r.id = v.recipe_id where r.household_id is null),
  (select ingredients from expected), 'B reads their ingredients');
select is((select count(*) from public.recipe_tags t join public.recipes r on r.id = t.recipe_id
  where r.household_id is null), (select tags from expected), 'B reads their tags');

-- ... and of household A, who still cannot see B's own recipe.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.recipes where household_id is null),
  (select recipes from expected), 'A reads every global recipe');
select is((select count(*) from public.recipe_versions v join public.recipes r on r.id = v.recipe_id
  where r.household_id is null), (select versions from expected), 'A reads their versions');
select is((select count(*) from public.recipe_ingredients i
  join public.recipe_versions v on v.id = i.version_id
  join public.recipes r on r.id = v.recipe_id where r.household_id is null),
  (select ingredients from expected), 'A reads their ingredients');
select is((select count(*) from public.recipe_tags t join public.recipes r on r.id = t.recipe_id
  where r.household_id is null), (select tags from expected), 'A reads their tags');
select is_empty($$ select 1 from public.recipes where id = 'b0000000-0000-0000-0000-00000000000e' $$,
  'A still cannot see B''s recipe');
select is_empty($$ select 1 from public.recipe_versions where id = 'b0000000-0000-0000-0000-00000000000d' $$,
  'or its version');

-- recipes: insert, update, delete.
select throws_ok($$ insert into public.recipes (household_id) values (null) $$,
  '42501', null, 'A cannot insert a global recipe');
select is(pg_temp.affected($$ update public.recipes set is_favorite = true, cooked_count = 99
  where household_id is null $$), 0::bigint, 'A cannot update a global recipe');
select is(pg_temp.affected($$ delete from public.recipes where household_id is null $$),
  0::bigint, 'A cannot delete a global recipe');

-- recipe_versions: insert, update, delete.
select throws_ok(format($$ insert into public.recipe_versions (recipe_id, kind, title, created_by)
  values (%L, 'variant', 'Mine', '00000000-0000-0000-0000-0000000000a1') $$, (select chili from expected)),
  '42501', null, 'A cannot insert a version into a global recipe');
select throws_ok(format($$ select public.save_recipe_version('variant', '{"title":"Mine"}', '[]', p_recipe_id => %L) $$,
  (select chili from expected)),
  '42501', null, 'nor through save_recipe_version');
select is(pg_temp.affected(format($$ update public.recipe_versions set title = 'hacked' where id = %L $$,
  (select chili_version from expected))), 0::bigint, 'A cannot update a global version');
select is(pg_temp.affected(format($$ delete from public.recipe_versions where id = %L $$,
  (select chili_version from expected))), 0::bigint, 'A cannot delete a global version');

-- recipe_ingredients: insert, update, delete.
select throws_ok(format($$ insert into public.recipe_ingredients (version_id, position, raw_text, name)
  values (%L, 99, 'arsenic', 'arsenic') $$, (select chili_version from expected)),
  '42501', null, 'A cannot insert an ingredient into a global version');
select is(pg_temp.affected(format($$ update public.recipe_ingredients set name = 'hacked' where version_id = %L $$,
  (select chili_version from expected))), 0::bigint, 'A cannot update a global ingredient');
select is(pg_temp.affected(format($$ delete from public.recipe_ingredients where version_id = %L $$,
  (select chili_version from expected))), 0::bigint, 'A cannot delete a global ingredient');

-- recipe_tags: insert, update, delete.
select throws_ok(format($$ insert into public.recipe_tags (recipe_id, tag_id, source)
  select %L, id, 'user' from public.tags where household_id is null and slug = 'pizza' $$,
  (select chili from expected)),
  '42501', null, 'A cannot tag a global recipe');
select is(pg_temp.affected(format($$ update public.recipe_tags set is_suppressed = true where recipe_id = %L $$,
  (select chili from expected))), 0::bigint, 'A cannot update a global recipe''s tags');
select is(pg_temp.affected(format($$ delete from public.recipe_tags where recipe_id = %L $$,
  (select chili from expected))), 0::bigint, 'A cannot delete a global recipe''s tags');

-- Moving household rows under a global recipe, or making a recipe global.
insert into ids select 'own', recipe_id from public.save_recipe_version(
  'original', '{"title":"Own"}', '[{"raw_text":"1 egg","quantity":1,"name":"egg"}]',
  p_household_id => '10000000-0000-0000-0000-000000000000');
insert into ids select 'own_version', v.id from public.recipe_versions v
  where v.recipe_id = (select id from ids where label = 'own');
select throws_ok(format($$ update public.recipes set household_id = null where id = %L $$,
  (select id from ids where label = 'own')), '42501', null, 'A cannot turn a recipe global');
select throws_ok(format($$ update public.recipe_versions set recipe_id = %L where id = %L $$,
  (select chili from expected), (select id from ids where label = 'own_version')),
  '42501', null, 'A cannot move a version under a global recipe');
select throws_ok(format($$ update public.recipe_ingredients set version_id = %L where version_id = %L $$,
  (select chili_version from expected), (select id from ids where label = 'own_version')),
  '42501', null, 'A cannot move an ingredient under a global version');
select throws_ok(format($$ insert into public.recipe_view_prefs (user_id, recipe_id, version_id)
  values ('00000000-0000-0000-0000-0000000000a1', %L, %L) $$,
  (select chili from expected), (select chili_version from expected)),
  '42501', null, 'A cannot write view prefs on a global recipe');

-- Planning a global recipe directly is refused; copy it first.
select throws_ok(format($$ select public.add_recipe_to_week(%L, null, '2026-09-13', 1) $$,
  (select chili from expected)), 'P0002', null, 'add_recipe_to_week refuses a global recipe');
-- Even a hand-made plan row pointing at one does not bump its cooked stats.
select public.ensure_plan('10000000-0000-0000-0000-000000000000', '2026-09-13');
insert into public.plan_recipes (plan_id, recipe_id)
select p.id, (select chili from expected) from public.plans p where p.week_start = '2026-09-13';
select public.finish_plan((select id from public.plans where week_start = '2026-09-13'), false);

-- Add to our library.
select throws_ok(format($$ select public.add_curated_recipe(%L, '20000000-0000-0000-0000-000000000000') $$,
  (select chili from expected)), '42501', null, 'A cannot copy into B''s household');
select throws_ok(format($$ select public.add_curated_recipe(%L, '10000000-0000-0000-0000-000000000000') $$,
  (select id from ids where label = 'own')), 'P0002', null, 'only a global recipe can be copied');
insert into ids select 'copy', public.add_curated_recipe(
  (select chili from expected), '10000000-0000-0000-0000-000000000000');
select results_eq(
  $$ select r.household_id, v.kind, v.title, v.created_by, v.is_locked
     from public.recipes r join public.recipe_versions v on v.recipe_id = r.id
     where r.id = (select id from ids where label = 'copy') $$,
  $$ values ('10000000-0000-0000-0000-000000000000'::uuid, 'original', 'Weeknight Beef Chili',
            '00000000-0000-0000-0000-0000000000a1'::uuid, false) $$,
  'the copy is an unlocked household original written by A');
select results_eq(
  $$ select i.position, i.raw_text, i.quantity, i.unit, i.name, i.prep_note, i.is_optional
     from public.recipe_ingredients i join public.recipe_versions v on v.id = i.version_id
     where v.recipe_id = (select id from ids where label = 'copy') order by i.position $$,
  $$ select position, raw_text, quantity, unit, name, prep_note, is_optional
     from public.recipe_ingredients where version_id = (select chili_version from expected)
     order by position $$,
  'the copy has the same ingredients');
select results_eq(
  $$ select tag_id, source from public.recipe_tags
     where recipe_id = (select id from ids where label = 'copy') order by tag_id $$,
  $$ select tag_id, source from public.recipe_tags
     where recipe_id = (select chili from expected) order by tag_id $$,
  'the copy has the same tags');

-- The copy is A's to edit.
select lives_ok(format($$ select public.save_recipe_version('original',
  '{"title":"Our Chili","servings":8}', '[{"raw_text":"2 lb beef","quantity":2,"unit":"lb","name":"beef"}]',
  p_recipe_id => %L) $$, (select id from ids where label = 'copy')),
  'A can edit the copy');
select results_eq(
  $$ select v.title from public.recipe_versions v where v.recipe_id = (select id from ids where label = 'copy') $$,
  $$ values ('Our Chili') $$, 'the edit landed on the copy');

-- The copy stays in A's household.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
select is_empty($$ select 1 from public.recipes where id = (select id from ids where label = 'copy') $$,
  'B cannot see A''s copy');
-- Globals are visible to B but do not make B's empty household C "not empty" for import.
select lives_ok($$ select public.import_household('30000000-0000-0000-0000-000000000000'::uuid,
  '{"format":"basketful-export","version":"2","stores":[],"tags":[],"recipes":[],"recipe_versions":[],
    "recipe_ingredients":[],"recipe_tags":[],"ingredient_catalog":[],"plans":[],"plan_days":[],
    "plan_recipes":[],"plan_items":[]}'::jsonb) $$,
  'globals do not count against an empty household');

reset role;
select is(pg_temp.global_snapshot(), (select snapshot from expected),
  'every global recipe, version, ingredient, and tag is byte-identical');

select * from finish();
rollback;
