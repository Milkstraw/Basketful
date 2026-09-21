-- P7-03/P7-04: admin RPCs for membership and for moving recipes (spec 14).
begin;
create extension if not exists pgtap with schema extensions;
select plan(44);

-- ...ad is the admin and is a member of no household - which is the point of
-- most of what follows. House A has a1 and two recipes, one manual and one
-- imported. House B has b1 (owner) and b2 (member). e1 and e2 are approved
-- with no household, f1 is unapproved, f2 is an unrelated approved account.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'b2@example.com'),
  ('00000000-0000-0000-0000-0000000000e1', 'e1@example.com'),
  ('00000000-0000-0000-0000-0000000000e2', 'e2@example.com'),
  ('00000000-0000-0000-0000-0000000000f1', 'f1@example.com'),
  ('00000000-0000-0000-0000-0000000000f2', 'f2@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
update public.account_approvals set approved_at = now()
where user_id <> '00000000-0000-0000-0000-0000000000f1';

insert into public.households (id, name) values
  ('20000000-0000-0000-0000-00000000000a', 'House A'),
  ('20000000-0000-0000-0000-00000000000b', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b2', 'member');
insert into public.stores (household_id, name, is_default) values
  ('20000000-0000-0000-0000-00000000000a', 'Grocery store', true);
insert into public.ingredient_catalog (household_id, canonical_name, category) values
  ('20000000-0000-0000-0000-00000000000a', 'salt', 'Spices');
insert into public.plans (household_id, week_start) values
  ('20000000-0000-0000-0000-00000000000a', '2026-09-14');

-- A manual recipe and an imported one, so the copy's lock can be checked both
-- ways round.
insert into public.recipes (id, household_id, created_by, source_url, source_url_normalized) values
  ('30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000a',
   '00000000-0000-0000-0000-0000000000a1', null, null),
  ('30000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-00000000000a',
   '00000000-0000-0000-0000-0000000000a1', 'https://example.com/soup', 'example.com/soup');
insert into public.recipe_versions (id, recipe_id, kind, title, servings, created_by, is_locked) values
  ('40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1',
   'original', 'Pancakes', 4, '00000000-0000-0000-0000-0000000000a1', false),
  ('40000000-0000-0000-0000-0000000000a2', '30000000-0000-0000-0000-0000000000a2',
   'original', 'Soup', 2, '00000000-0000-0000-0000-0000000000a1', true);
insert into public.recipe_ingredients (version_id, position, raw_text, name) values
  ('40000000-0000-0000-0000-0000000000a1', 0, '2 cups flour', 'flour'),
  ('40000000-0000-0000-0000-0000000000a1', 1, '1 tsp salt', 'salt'),
  ('40000000-0000-0000-0000-0000000000a1', 2, '2 eggs', 'egg');
-- A variant of the locked original, the thing a copy must refuse.
insert into public.recipe_versions (id, recipe_id, kind, title, created_by, based_on_version_id) values
  ('40000000-0000-0000-0000-0000000000a3', '30000000-0000-0000-0000-0000000000a2',
   'variant', 'Soup, ours', '00000000-0000-0000-0000-0000000000a1',
   '40000000-0000-0000-0000-0000000000a2');

create temp table snap (label text primary key, doc jsonb) on commit drop;
create temp table made (label text primary key, id uuid) on commit drop;
grant insert, select on made to authenticated;

-- a non-admin --------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select throws_ok(
  $$ select public.admin_add_member('00000000-0000-0000-0000-0000000000e1',
       '20000000-0000-0000-0000-00000000000a', 'member') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_add_member');
select throws_ok(
  $$ select public.admin_create_household_for('00000000-0000-0000-0000-0000000000e1', 'Nope') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_create_household_for');
select throws_ok(
  $$ select public.admin_set_role('00000000-0000-0000-0000-0000000000b2',
       '20000000-0000-0000-0000-00000000000b', 'owner') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_set_role');
select throws_ok(
  $$ select public.admin_remove_member('00000000-0000-0000-0000-0000000000b2',
       '20000000-0000-0000-0000-00000000000b') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_remove_member');
select throws_ok(
  $$ select public.admin_copy_recipe('30000000-0000-0000-0000-0000000000a1',
       '20000000-0000-0000-0000-00000000000b') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_copy_recipe');
select throws_ok(
  $$ select public.admin_promote_recipe('30000000-0000-0000-0000-0000000000a1') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_promote_recipe');
select throws_ok(
  $$ select public.admin_demote_recipe('30000000-0000-0000-0000-0000000000a1') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_demote_recipe');

-- membership (P7-03) --------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);

select throws_ok(
  $$ select public.admin_add_member('00000000-0000-0000-0000-0000000000f1',
       '20000000-0000-0000-0000-00000000000a', 'member') $$,
  '42501', 'account is not approved',
  'admin_add_member refuses an account that is not approved');
select throws_ok(
  $$ select public.admin_add_member('00000000-0000-0000-0000-0000000000b2',
       '20000000-0000-0000-0000-00000000000a', 'member') $$,
  'BF409', 'already in a household',
  'admin_add_member refuses a user who is already in another household');
select throws_ok(
  $$ select public.admin_set_role('00000000-0000-0000-0000-0000000000b2',
       '20000000-0000-0000-0000-00000000000b', 'boss') $$,
  '22023', null, 'admin_set_role refuses a role that is not owner or member');

select public.admin_add_member('00000000-0000-0000-0000-0000000000e1',
  '20000000-0000-0000-0000-00000000000a', 'member');
-- The same call again is a no-op on the data that still logs.
select public.admin_add_member('00000000-0000-0000-0000-0000000000e1',
  '20000000-0000-0000-0000-00000000000a', 'member');
select public.admin_set_role('00000000-0000-0000-0000-0000000000b2',
  '20000000-0000-0000-0000-00000000000b', 'owner');
insert into made select 'created', public.admin_create_household_for(
  '00000000-0000-0000-0000-0000000000e2', '   ');

reset role;
select results_eq(
  $$ select role from public.household_members
     where user_id = '00000000-0000-0000-0000-0000000000e1' $$,
  $$ values ('member') $$,
  'admin_add_member puts the user in the household, once');
select results_eq(
  $$ select target_household_id, target_user_id, detail ->> 'role'
     from public.admin_audit_log where action = 'add_member' $$,
  $$ values ('20000000-0000-0000-0000-00000000000a'::uuid,
             '00000000-0000-0000-0000-0000000000e1'::uuid, 'member'),
            ('20000000-0000-0000-0000-00000000000a'::uuid,
             '00000000-0000-0000-0000-0000000000e1'::uuid, 'member') $$,
  'add_member names both targets, and the repeat still logs');
select results_eq(
  $$ select role from public.household_members
     where user_id = '00000000-0000-0000-0000-0000000000b2' $$,
  $$ values ('owner') $$,
  'admin_set_role changes the role');
select is(
  (select count(*)::int from public.admin_audit_log where action = 'set_role'), 1,
  'admin_set_role logs');

-- An admin-made household must be the same starting point as a self-made one,
-- so e2's is compared against one create_household makes for f2 rather than
-- against a hand-written list of rows.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
insert into made select 'self', public.create_household('   ');
reset role;

select results_eq(
  $$ select name from public.households where id = (select id from made where label = 'created') $$,
  $$ values ('Home') $$,
  'a blank name falls back to the same default create_household uses');
select results_eq(
  $$ select role from public.household_members
     where user_id = '00000000-0000-0000-0000-0000000000e2' $$,
  $$ values ('owner') $$,
  'admin_create_household_for makes the user the owner');
select results_eq(
  $$ select name, position, is_default, aisle_order from public.stores
     where household_id = (select id from made where label = 'created') $$,
  $$ select name, position, is_default, aisle_order from public.stores
     where household_id = (select id from made where label = 'self') $$,
  'the admin-made household gets the same default store');
select is(
  (select count(*)::int from (
     (select canonical_name, aliases, category, is_staple, purchase_unit, purchase_size
      from public.ingredient_catalog where household_id = (select id from made where label = 'created'))
     except all
     (select canonical_name, aliases, category, is_staple, purchase_unit, purchase_size
      from public.ingredient_catalog where household_id = (select id from made where label = 'self'))
   ) d)
  + (select count(*)::int from (
     (select canonical_name, aliases, category, is_staple, purchase_unit, purchase_size
      from public.ingredient_catalog where household_id = (select id from made where label = 'self'))
     except all
     (select canonical_name, aliases, category, is_staple, purchase_unit, purchase_size
      from public.ingredient_catalog where household_id = (select id from made where label = 'created'))
   ) e),
  0,
  'the admin-made household gets the same catalog, row for row');

-- Removing a member is not a delete.
insert into snap select 'house_a', jsonb_build_object(
  'recipes', (select count(*) from public.recipes where household_id = '20000000-0000-0000-0000-00000000000a'),
  'plans', (select count(*) from public.plans where household_id = '20000000-0000-0000-0000-00000000000a'),
  'stores', (select count(*) from public.stores where household_id = '20000000-0000-0000-0000-00000000000a'),
  'catalog', (select count(*) from public.ingredient_catalog where household_id = '20000000-0000-0000-0000-00000000000a'));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
select throws_ok(
  $$ select public.admin_remove_member('00000000-0000-0000-0000-0000000000f2',
       '20000000-0000-0000-0000-00000000000a') $$,
  'P0002', 'membership not found', 'removing a membership that is not there raises P0002');
select public.admin_remove_member('00000000-0000-0000-0000-0000000000e1',
  '20000000-0000-0000-0000-00000000000a');
select public.admin_remove_member('00000000-0000-0000-0000-0000000000a1',
  '20000000-0000-0000-0000-00000000000a');
reset role;

select is(
  (select count(*)::int from public.household_members
   where household_id = '20000000-0000-0000-0000-00000000000a'),
  0,
  'admin_remove_member removes the last member too');
select results_eq(
  $$ select jsonb_build_object(
       'recipes', (select count(*) from public.recipes where household_id = '20000000-0000-0000-0000-00000000000a'),
       'plans', (select count(*) from public.plans where household_id = '20000000-0000-0000-0000-00000000000a'),
       'stores', (select count(*) from public.stores where household_id = '20000000-0000-0000-0000-00000000000a'),
       'catalog', (select count(*) from public.ingredient_catalog where household_id = '20000000-0000-0000-0000-00000000000a')) $$,
  $$ select doc from snap where label = 'house_a' $$,
  'no recipe, plan, store or catalog row went with the members');
select is(
  (select count(*)::int from public.households where id = '20000000-0000-0000-0000-00000000000a'),
  1,
  'the household with no members still exists, data and all');

-- recipes (P7-04) -----------------------------------------------------------
-- The admin is in no household, so every write below is into a household they
-- are not a member of. If any table is ever declared `force row level
-- security`, this is what breaks first.
select is(
  (select count(*)::int from public.household_members
   where user_id = '00000000-0000-0000-0000-0000000000ad'),
  0,
  'the admin is a member of no household, so the copies below bypass no RLS of their own');

insert into snap select 'source', jsonb_build_object(
  'recipe', (select to_jsonb(r) from public.recipes r where r.id = '30000000-0000-0000-0000-0000000000a1'),
  'version', (select to_jsonb(v) from public.recipe_versions v where v.id = '40000000-0000-0000-0000-0000000000a1'),
  'ingredients', (select jsonb_agg(to_jsonb(i) order by i.position)
                  from public.recipe_ingredients i where i.version_id = '40000000-0000-0000-0000-0000000000a1'));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
insert into made select 'manual', public.admin_copy_recipe(
  '30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000b');
insert into made select 'imported', public.admin_copy_recipe(
  '30000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-00000000000b');
-- One recipe per url per household, the same rule B's own imports live under.
select throws_ok(
  $$ select public.admin_copy_recipe('30000000-0000-0000-0000-0000000000a2',
       '20000000-0000-0000-0000-00000000000b') $$,
  'BF409', 'the target household already has this recipe',
  'copying an imported recipe into a household that already has that url is refused');
-- The manual one has no url, so a second copy of it is fine.
insert into made select 'manual2', public.admin_copy_recipe(
  '30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000b');
-- A variant of a locked original is refused outright. Called at the internal
-- layer because that is the only layer that takes a version id; admin_copy_recipe
-- always resolves the original.
reset role;
select throws_ok(
  $$ select public.admin_copy_version_into('40000000-0000-0000-0000-0000000000a3',
       '20000000-0000-0000-0000-00000000000b') $$,
  '42501', 'only an original version can be copied',
  'copying a variant of a locked original is refused');
select is(
  (select count(*)::int from public.recipes where household_id = '20000000-0000-0000-0000-00000000000b'),
  3,
  'the refused variant copy wrote nothing, and the second manual copy is a second recipe');

select results_eq(
  $$ select jsonb_build_object(
       'recipe', (select to_jsonb(r) from public.recipes r where r.id = '30000000-0000-0000-0000-0000000000a1'),
       'version', (select to_jsonb(v) from public.recipe_versions v where v.id = '40000000-0000-0000-0000-0000000000a1'),
       'ingredients', (select jsonb_agg(to_jsonb(i) order by i.position)
                       from public.recipe_ingredients i where i.version_id = '40000000-0000-0000-0000-0000000000a1')) $$,
  $$ select doc from snap where label = 'source' $$,
  'the source recipe, version and ingredients are identical after the copy, updated_at included');
select results_eq(
  $$ select i.position, i.raw_text from public.recipe_ingredients i
     join public.recipe_versions v on v.id = i.version_id
     where v.recipe_id = (select id from made where label = 'manual') order by i.position $$,
  $$ values (0, '2 cups flour'), (1, '1 tsp salt'), (2, '2 eggs') $$,
  'the copy carries the same ingredients in the same order');
select results_eq(
  $$ select v.kind, v.is_locked, v.created_by from public.recipe_versions v
     where v.recipe_id = (select id from made where label = 'manual') $$,
  $$ values ('original', false, '00000000-0000-0000-0000-0000000000b1'::uuid) $$,
  'a manual copy is an unlocked original authored by a member of B, not by the admin');
select results_eq(
  $$ select v.is_locked, r.source_url from public.recipe_versions v
     join public.recipes r on r.id = v.recipe_id
     where v.recipe_id = (select id from made where label = 'imported') $$,
  $$ values (true, 'https://example.com/soup') $$,
  'an imported copy lands locked, carrying its source url');
select results_eq(
  $$ select detail ->> 'source_household_id', target_household_id::text
     from public.admin_audit_log where action = 'copy_recipe'
     and detail ->> 'source_recipe_id' = '30000000-0000-0000-0000-0000000000a1' $$,
  $$ values ('20000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000b'),
            ('20000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000b') $$,
  'each copy audit row names the source household as well as the target');

-- The target household's own members can use what they were given.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select lives_ok(
  $$ update public.recipe_versions set title = 'Pancakes, ours'
     where recipe_id = (select id from made where label = 'manual') $$,
  'a member of B can update the copied manual original');
select is(
  (select title from public.recipe_versions
   where recipe_id = (select id from made where label = 'manual')),
  'Pancakes, ours',
  'and the update took');
select lives_ok(
  $$ update public.recipe_versions set title = 'Soup, ours'
     where recipe_id = (select id from made where label = 'imported') $$,
  'updating the copied imported original is filtered out rather than erroring');
select is(
  (select title from public.recipe_versions
   where recipe_id = (select id from made where label = 'imported') and kind = 'original'),
  'Soup',
  'the locked imported original did not change');
select lives_ok(
  $$ select public.save_recipe_version('variant', '{"title":"Soup, our way"}'::jsonb, '[]'::jsonb,
       (select id from made where label = 'imported')) $$,
  'a member of B can still make a variant of the copied imported original');

-- promote and demote --------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
insert into made select 'global', public.admin_promote_recipe('30000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ select public.admin_promote_recipe('30000000-0000-0000-0000-0000000000a1') $$,
  'BF409', 'already promoted', 'promoting the same recipe twice is refused');

-- f2 is in a household of their own and has nothing to do with A or B.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated"}', true);
select results_eq(
  $$ select v.title from public.recipe_versions v
     where v.recipe_id = (select id from made where label = 'global') $$,
  $$ values ('Pancakes') $$,
  'an unrelated household can read the promoted recipe');
insert into made select 'adopted', public.add_curated_recipe(
  (select id from made where label = 'global'), (select id from made where label = 'self'));
reset role;

select results_eq(
  $$ select household_id, promoted_from_recipe_id from public.recipes
     where id = (select id from made where label = 'global') $$,
  $$ values (null::uuid, '30000000-0000-0000-0000-0000000000a1'::uuid) $$,
  'the promoted row is global and records what it came from');
select results_eq(
  $$ select jsonb_build_object(
       'recipe', (select to_jsonb(r) from public.recipes r where r.id = '30000000-0000-0000-0000-0000000000a1'),
       'version', (select to_jsonb(v) from public.recipe_versions v where v.id = '40000000-0000-0000-0000-0000000000a1'),
       'ingredients', (select jsonb_agg(to_jsonb(i) order by i.position)
                       from public.recipe_ingredients i where i.version_id = '40000000-0000-0000-0000-0000000000a1')) $$,
  $$ select doc from snap where label = 'source' $$,
  'promote left the source household''s own recipe untouched');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
-- Called with the source recipe's id, which is what the /admin screen is
-- looking at; the global's own id works too.
select public.admin_demote_recipe('30000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ select public.admin_demote_recipe('30000000-0000-0000-0000-0000000000a1') $$,
  'P0002', 'curated recipe not found', 'demoting what is no longer promoted raises P0002');
reset role;

select is(
  (select count(*)::int from public.recipes where id = (select id from made where label = 'global')),
  0,
  'demote removes the global row');
select is(
  (select count(*)::int from public.recipes where id = (select id from made where label = 'adopted')),
  1,
  'the household that had already copied it via "Add to our library" keeps its copy');
select is(
  (select count(*)::int from public.recipes where id = '30000000-0000-0000-0000-0000000000a1'),
  1,
  'and the source household still has its own');

select * from finish();
rollback;
