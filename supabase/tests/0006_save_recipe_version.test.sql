-- P1-05: save_recipe_version creates, updates, upserts variants, replaces
-- ingredients atomically (spec section 10), and rejects stale saves.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');

-- Results land in a temp table so later statements, and other roles, can read them.
create temp table saved (label text, recipe_id uuid, version_id uuid, updated timestamptz);
grant all on saved to authenticated, service_role;

-- A1 creates a manual recipe.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into saved
select 'chili', * from public.save_recipe_version(
  'original',
  '{"title":"Chili","servings":4,"instructions":[{"text":"Brown the beef"}]}',
  '[{"raw_text":"1 lb ground beef","quantity":1,"unit":"lb","name":"ground beef"},
    {"raw_text":"1 onion","quantity":1,"name":"yellow onion"}]',
  p_household_id => '10000000-0000-0000-0000-000000000000'
);

select results_eq(
  $$ select r.created_by, v.kind, v.is_locked, v.title
     from saved s join public.recipes r on r.id = s.recipe_id
     join public.recipe_versions v on v.id = s.version_id where s.label = 'chili' $$,
  $$ values ('00000000-0000-0000-0000-0000000000a1'::uuid, 'original', false, 'Chili') $$,
  'create makes the recipe and an unlocked original owned by the caller'
);
select results_eq(
  $$ select position, name from public.recipe_ingredients
     where version_id = (select version_id from saved where label = 'chili') order by position $$,
  $$ values (0, 'ground beef'), (1, 'yellow onion') $$,
  'create inserts ingredients with positions from their order'
);

-- An import is locked.
insert into saved
select 'tacos', * from public.save_recipe_version(
  'original', '{"title":"Tacos"}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000',
  p_recipe => '{"source_url":"https://example.com/tacos","source_url_normalized":"example.com/tacos","source_domain":"example.com"}'
);
select results_eq(
  $$ select v.is_locked, r.source_domain from saved s
     join public.recipes r on r.id = s.recipe_id
     join public.recipe_versions v on v.id = s.version_id where s.label = 'tacos' $$,
  $$ values (true, 'example.com') $$,
  'a recipe with a source_url gets a locked original'
);

-- The author updates the manual original; ingredients are replaced, not appended.
select lives_ok(
  $$ select public.save_recipe_version(
       'original', '{"title":"Chili, hotter","servings":6}',
       '[{"raw_text":"2 lb ground beef","quantity":2,"unit":"lb","name":"ground beef"},
         {"raw_text":"1 tbsp chili powder","quantity":1,"unit":"tbsp","name":"chili powder"},
         {"raw_text":"1 can beans","quantity":1,"unit":"can","name":"kidney beans"}]',
       p_recipe_id => (select recipe_id from saved where label = 'chili')) $$,
  'author can update their manual original'
);
select results_eq(
  $$ select name from public.recipe_ingredients
     where version_id = (select version_id from saved where label = 'chili') order by position $$,
  $$ values ('ground beef'), ('chili powder'), ('kidney beans') $$,
  'ingredients are replaced wholesale'
);

-- Atomic: a bad ingredient row rolls back the whole save.
select throws_ok(
  $$ select public.save_recipe_version(
       'original', '{"title":"Chili, ruined"}',
       '[{"raw_text":"1 cup water","name":"water"}, {"raw_text":"no name"}]',
       p_recipe_id => (select recipe_id from saved where label = 'chili')) $$,
  '23502', null, 'an invalid ingredient row fails the save'
);
select results_eq(
  $$ select v.title, count(i.id) from public.recipe_versions v
     left join public.recipe_ingredients i on i.version_id = v.id
     where v.id = (select version_id from saved where label = 'chili') group by v.title $$,
  $$ values ('Chili, hotter', 3::bigint) $$,
  'save_recipe_version replaces ingredients atomically: title and ingredients unchanged after a failed save'
);

select throws_ok(
  $$ select public.save_recipe_version('original', '{"title":"Tacos, edited"}', '[]',
       p_recipe_id => (select recipe_id from saved where label = 'tacos')) $$,
  '42501', null, 'nobody can update a locked original through the RPC'
);

-- Variants: A1 creates our version of the tacos.
insert into saved
select 'ours', * from public.save_recipe_version(
  'variant', '{"title":"Tacos, our version"}',
  '[{"raw_text":"1 lb chicken","quantity":1,"unit":"lb","name":"chicken thigh"}]',
  p_recipe_id => (select recipe_id from saved where label = 'tacos')
);
select results_eq(
  $$ select v.kind, v.scope, v.scope_user_id, v.based_on_version_id
     from public.recipe_versions v where v.id = (select version_id from saved where label = 'ours') $$,
  $$ values ('variant', 'household', null::uuid, null::uuid) $$,
  'variant defaults to household scope'
);

-- A2 (the other member) cannot edit A1's manual original, but can save our version.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ select public.save_recipe_version('original', '{"title":"Not yours"}', '[]',
       p_recipe_id => (select recipe_id from saved where label = 'chili')) $$,
  '42501', null, 'the other member cannot update the author''s manual original'
);
insert into saved
select 'ours again', * from public.save_recipe_version(
  'variant', '{"title":"Tacos, ours, spicier"}', '[]',
  p_recipe_id => (select recipe_id from saved where label = 'tacos'),
  p_expected_updated_at => (select updated from saved where label = 'ours')
);
select is(
  (select version_id from saved where label = 'ours again'),
  (select version_id from saved where label = 'ours'),
  'saving our version again updates the same row instead of adding one'
);
select is(
  (select count(*) from public.recipe_versions
   where recipe_id = (select recipe_id from saved where label = 'tacos') and kind = 'variant'),
  1::bigint,
  'still one household variant'
);
select is(
  (select count(*) from public.recipe_ingredients where version_id = (select version_id from saved where label = 'ours')),
  0::bigint,
  'variant ingredients are replaced too'
);

-- Conflict check.
select throws_ok(
  $$ select public.save_recipe_version('variant', '{"title":"stale"}', '[]',
       p_recipe_id => (select recipe_id from saved where label = 'tacos'),
       p_expected_updated_at => '2000-01-01') $$,
  'BF409', 'someone else saved first', 'a stale expected updated_at is rejected'
);

-- edit_scope 'user' produces a personal variant alongside the household one.
insert into public.user_settings (user_id, edit_scope) values ('00000000-0000-0000-0000-0000000000a2', 'user');
insert into saved
select 'mine', * from public.save_recipe_version(
  'variant', '{"title":"Tacos, A2 only"}', '[]',
  p_recipe_id => (select recipe_id from saved where label = 'tacos')
);
select results_eq(
  $$ select scope, scope_user_id from public.recipe_versions
     where id = (select version_id from saved where label = 'mine') $$,
  $$ values ('user', '00000000-0000-0000-0000-0000000000a2'::uuid) $$,
  'edit_scope user saves a user-scoped variant'
);

-- Household B cannot create in household A or save into A's recipes.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ select public.save_recipe_version('original', '{"title":"Intruder"}', '[]',
       p_household_id => '10000000-0000-0000-0000-000000000000') $$,
  '42501', null, 'cannot create a recipe in another household'
);
select throws_ok(
  $$ select public.save_recipe_version('variant', '{"title":"Intruder"}', '[]',
       p_recipe_id => (select recipe_id from saved where label = 'tacos')) $$,
  '42501', null, 'cannot add a variant to another household''s recipe'
);

-- Anonymous callers cannot run it at all.
reset role;
set local role anon;
select throws_ok(
  $$ select public.save_recipe_version('original', '{"title":"anon"}', '[]') $$,
  '42501', null, 'anon cannot execute save_recipe_version'
);

-- Re-import: service_role replaces the locked original and refreshes the snapshot.
reset role;
set local role service_role;
select lives_ok(
  $$ select public.save_recipe_version('original', '{"title":"Tacos, re-imported"}',
       '[{"raw_text":"8 tortillas","quantity":8,"name":"tortillas"}]',
       p_recipe_id => (select recipe_id from saved where label = 'tacos'),
       p_recipe => '{"import_snapshot":{"name":"Tacos v2"},"imported_at":"2026-09-14T00:00:00Z"}') $$,
  'service_role can replace a locked original'
);
select results_eq(
  $$ select v.title, v.is_locked, r.import_snapshot ->> 'name', r.source_domain
     from public.recipe_versions v join public.recipes r on r.id = v.recipe_id
     where v.id = (select version_id from saved where label = 'tacos') $$,
  $$ values ('Tacos, re-imported', true, 'Tacos v2', 'example.com') $$,
  're-import keeps the lock and source, and updates the snapshot'
);

select * from finish();
rollback;
