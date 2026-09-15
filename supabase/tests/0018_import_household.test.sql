-- P3-06: import_household restores an export into an empty household.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B'),
  ('30000000-0000-0000-0000-000000000000', 'House C');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('30000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
-- A starts with a seeded-style default store and catalog row.
insert into public.stores (household_id, name, position, is_default) values
  ('10000000-0000-0000-0000-000000000000', 'Old store', 0, true);
insert into public.ingredient_catalog (household_id, canonical_name, category) values
  ('10000000-0000-0000-0000-000000000000', 'salt', 'Pantry'),
  ('10000000-0000-0000-0000-000000000000', 'cumin', 'Spices');
-- B has a recipe whose ids a hostile file will name.
insert into public.recipes (id, household_id) values
  ('b0000000-0000-0000-0000-00000000000e', '20000000-0000-0000-0000-000000000000');
insert into public.recipe_versions (id, recipe_id, kind, title) values
  ('b0000000-0000-0000-0000-00000000000d', 'b0000000-0000-0000-0000-00000000000e', 'original', 'B soup');

create temp table payload (name text primary key, data jsonb);
grant select on payload to authenticated;
create temp table result (data jsonb);
grant all on result to authenticated;

insert into payload values ('main', $json$
{
  "format": "basketful-export", "version": 2,
  "household": {"id": "20000000-0000-0000-0000-000000000000", "default_servings": 6},
  "stores": [
    {"id": "00000000-0000-0000-0000-0000000005a1", "household_id": "20000000-0000-0000-0000-000000000000", "name": "Winco", "position": 0, "is_default": true, "aisle_order": ["Produce", "Other"]},
    {"id": "00000000-0000-0000-0000-0000000005a2", "name": "Costco", "position": 1, "is_default": false}
  ],
  "tags": [{"id": "00000000-0000-0000-0000-0000000007a1", "family": "other", "slug": "date-night", "label": "Date night"}],
  "recipes": [
    {"id": "00000000-0000-0000-0000-0000000001a1", "household_id": "20000000-0000-0000-0000-000000000000", "created_by": "00000000-0000-0000-0000-0000000000b1", "image_path": "99999999-9999-9999-9999-999999999999/r1-abc.jpg", "is_favorite": true, "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-02-01T00:00:00Z", "tint": 5},
    {"id": "00000000-0000-0000-0000-0000000001a2", "created_at": "2026-03-01T00:00:00Z"}
  ],
  "recipe_versions": [
    {"id": "00000000-0000-0000-0000-0000000002a1", "recipe_id": "00000000-0000-0000-0000-0000000001a1", "kind": "original", "scope": "household", "title": "Tacos", "is_locked": true, "created_by": "00000000-0000-0000-0000-0000000000b1"},
    {"id": "00000000-0000-0000-0000-0000000002a2", "recipe_id": "00000000-0000-0000-0000-0000000001a1", "kind": "variant", "scope": "household", "title": "Our tacos", "based_on_version_id": "00000000-0000-0000-0000-0000000002a1"},
    {"id": "00000000-0000-0000-0000-0000000002a3", "recipe_id": "00000000-0000-0000-0000-0000000001a1", "kind": "variant", "scope": "user", "scope_user_id": "00000000-0000-0000-0000-0000000000b1", "title": "B's tacos"},
    {"id": "00000000-0000-0000-0000-0000000002a4", "recipe_id": "00000000-0000-0000-0000-0000000001a2", "kind": "original", "scope": "household", "title": "Soup"}
  ],
  "recipe_ingredients": [
    {"version_id": "00000000-0000-0000-0000-0000000002a1", "position": 0, "raw_text": "1 lime", "name": "lime"},
    {"version_id": "00000000-0000-0000-0000-0000000002a3", "position": 0, "raw_text": "salt", "name": "salt"}
  ],
  "recipe_tags": [
    {"recipe_id": "00000000-0000-0000-0000-0000000001a1", "tag_id": "00000000-0000-0000-0000-0000000004a1", "source": "auto", "tag_family": "cuisine", "tag_slug": "mexican", "tag_is_global": true},
    {"recipe_id": "00000000-0000-0000-0000-0000000001a1", "tag_id": "00000000-0000-0000-0000-0000000007a1", "source": "user", "tag_family": "other", "tag_slug": "date-night", "tag_is_global": false},
    {"recipe_id": "00000000-0000-0000-0000-0000000001a1", "tag_id": "00000000-0000-0000-0000-0000000004a2", "source": "auto", "tag_family": "cuisine", "tag_slug": "no-such-tag", "tag_is_global": true}
  ],
  "ingredient_catalog": [{"canonical_name": "salt", "category": "Spices", "is_staple": true, "store_id": "00000000-0000-0000-0000-0000000005a2"}],
  "plans": [{"id": "00000000-0000-0000-0000-0000000003a1", "household_id": "20000000-0000-0000-0000-000000000000", "week_start": "2026-09-13", "status": "shopping"}],
  "plan_days": [{"plan_id": "00000000-0000-0000-0000-0000000003a1", "day": 2, "has_meal": false, "note": "out"}],
  "plan_recipes": [{"plan_id": "00000000-0000-0000-0000-0000000003a1", "recipe_id": "00000000-0000-0000-0000-0000000001a1", "version_id": "00000000-0000-0000-0000-0000000002a2", "day": 0, "position": 0, "servings_multiplier": 1.5}],
  "plan_items": [{"plan_id": "00000000-0000-0000-0000-0000000003a1", "store_id": "00000000-0000-0000-0000-0000000005a1", "name": "lime", "is_checked": true,
    "sources": [{"recipe_id": "00000000-0000-0000-0000-0000000001a1", "version_id": "00000000-0000-0000-0000-0000000002a1", "title": "Tacos"}]}]
}
$json$);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$ select public.import_household('10000000-0000-0000-0000-000000000000', (select data from payload where name = 'main')) $$,
  '42501', null,
  'a caller who is not a member of the household is refused'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok(
  $$ insert into result select public.import_household('10000000-0000-0000-0000-000000000000', (select data from payload where name = 'main')) $$,
  'a member imports into an empty household'
);
reset role;

select is(
  (select data - 'stores' - 'plans' - 'plan_days' - 'ingredient_catalog' from result),
  '{"recipes": 2, "recipe_versions": 3, "skipped_versions": 1, "recipe_ingredients": 1,
    "recipe_tags": 2, "skipped_tags": 1, "tags": 1, "plan_recipes": 1, "plan_items": 1}'::jsonb,
  'the RPC reports imported and skipped counts'
);

create temp table a_recipe as
  select r.* from public.recipes r join public.recipe_versions v on v.recipe_id = r.id
  where r.household_id = '10000000-0000-0000-0000-000000000000' and v.title = 'Tacos';

select is((select count(*)::int from public.recipes where household_id = '10000000-0000-0000-0000-000000000000'), 2,
  'both recipes land in the target household');
select is((select count(*)::int from public.recipes where id::text like '00000000-0000-0000-0000-0000000001a%'), 0,
  'no recipe keeps its id from the file');
select is((select count(*)::int from public.recipes where household_id = '20000000-0000-0000-0000-000000000000'), 1,
  'the household named in the file gains nothing');
select is((select image_path from a_recipe), '10000000-0000-0000-0000-000000000000/r1-abc.jpg',
  'image_path is re-prefixed to the target household');
select is((select created_by from a_recipe), '00000000-0000-0000-0000-0000000000a1'::uuid,
  'created_by of a non-member becomes the caller');
select ok((select is_favorite and updated_at = '2026-02-01T00:00:00Z' from a_recipe),
  'recipe fields and timestamps are restored');

select results_eq(
  $$ select v.kind, v.title, v.is_locked, b.title from public.recipe_versions v
     left join public.recipe_versions b on b.id = v.based_on_version_id
     where v.recipe_id = (select id from a_recipe) order by v.kind $$,
  $$ values ('original', 'Tacos', true, null::text), ('variant', 'Our tacos', false, 'Tacos') $$,
  'versions attach to the new recipe, the locked original stays locked, based_on is remapped, the non-member user variant is skipped'
);
select is(
  (select v.title from public.recipe_ingredients i join public.recipe_versions v on v.id = i.version_id
   where v.recipe_id = (select id from a_recipe)),
  'Tacos', 'ingredients attach to the remapped version');

select results_eq(
  $$ select t.slug, t.household_id is null from public.recipe_tags rt join public.tags t on t.id = rt.tag_id
     where rt.recipe_id = (select id from a_recipe) order by t.slug $$,
  $$ values ('date-night', false), ('mexican', true) $$,
  'the global tag resolves by slug and the household tag through the file''s tag rows'
);
select is((select count(*)::int from public.tags where slug = 'date-night' and household_id = '10000000-0000-0000-0000-000000000000'), 1,
  'the household tag belongs to the target household');
select ok((select search_text @@ 'mexican'::tsquery and search_text @@ 'lime'::tsquery from public.recipes where id = (select id from a_recipe)),
  'search_text is rebuilt by the triggers');

select results_eq(
  $$ select name, is_default, aisle_order from public.stores
     where household_id = '10000000-0000-0000-0000-000000000000' order by position $$,
  $$ values ('Winco', true, array['Produce', 'Other']),
            ('Costco', false, array['Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery', 'Deli', 'Frozen',
                                    'Pantry', 'Canned', 'Spices', 'Beverages', 'Household', 'Other']) $$,
  'stores are replaced by the export''s, with one default'
);
select results_eq(
  $$ select c.canonical_name, c.category, s.name from public.ingredient_catalog c
     left join public.stores s on s.id = c.store_id
     where c.household_id = '10000000-0000-0000-0000-000000000000' order by 1 $$,
  $$ values ('cumin', 'Spices', null::text), ('salt', 'Spices', 'Costco') $$,
  'the catalog merges by name, the export wins, and store_id is remapped'
);
select is((select default_servings from public.households where id = '10000000-0000-0000-0000-000000000000'), 6::numeric,
  'default_servings is restored');

select results_eq(
  $$ select d.day::int, d.has_meal from public.plan_days d join public.plans p on p.id = d.plan_id
     where p.household_id = '10000000-0000-0000-0000-000000000000' and not d.has_meal $$,
  $$ values (2, false) $$,
  'plan days exist and take the file''s has_meal'
);
select is(
  (select v.title from public.plan_recipes pr join public.plans p on p.id = pr.plan_id
   join public.recipe_versions v on v.id = pr.version_id
   where p.household_id = '10000000-0000-0000-0000-000000000000' and pr.recipe_id = (select id from a_recipe)),
  'Our tacos', 'plan recipes point at the new recipe and remapped version');
select ok(
  (select s.name = 'Winco' and it.is_checked and it.sources -> 0 ->> 'recipe_id' = (select id::text from a_recipe)
          and it.sources -> 0 ->> 'title' = 'Tacos'
   from public.plan_items it join public.plans p on p.id = it.plan_id join public.stores s on s.id = it.store_id
   where p.household_id = '10000000-0000-0000-0000-000000000000'),
  'plan items keep check state with remapped store and sources');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ select public.import_household('10000000-0000-0000-0000-000000000000', (select data from payload where name = 'main')) $$,
  'BF409', null,
  'a household that already has recipes is refused'
);

-- A bad row (a version with no title) rolls back everything, stores included.
reset role;
insert into public.stores (household_id, name, is_default) values ('30000000-0000-0000-0000-000000000000', 'C store', true);
insert into payload
  select 'bad', jsonb_set(data, '{recipe_versions,3,title}', 'null') from payload where name = 'main';
set local role authenticated;
select throws_ok(
  $$ select public.import_household('30000000-0000-0000-0000-000000000000', (select data from payload where name = 'bad')) $$,
  '23502', null,
  'a row violating a constraint fails the import'
);
reset role;
select ok(
  (select count(*) = 0 from public.recipes where household_id = '30000000-0000-0000-0000-000000000000')
  and (select count(*) = 0 from public.tags where household_id = '30000000-0000-0000-0000-000000000000')
  and (select array_agg(name) = array['C store'] from public.stores where household_id = '30000000-0000-0000-0000-000000000000'),
  'nothing from the failed import remains'
);

-- A file naming another household's recipe as a version's parent cannot attach to it.
insert into payload values ('hostile', $json$
{
  "format": "basketful-export", "version": 1, "household": {},
  "stores": [], "tags": [], "recipes": [],
  "recipe_versions": [{"id": "b0000000-0000-0000-0000-0000000000f1", "recipe_id": "b0000000-0000-0000-0000-00000000000e", "kind": "variant", "title": "Hijack"}],
  "recipe_ingredients": [{"version_id": "b0000000-0000-0000-0000-00000000000d", "raw_text": "x", "name": "x"}],
  "recipe_tags": [], "ingredient_catalog": [], "plans": [], "plan_days": [], "plan_recipes": [], "plan_items": []
}
$json$);
set local role authenticated;
select throws_ok(
  $$ select public.import_household('30000000-0000-0000-0000-000000000000', (select data from payload where name = 'hostile')) $$,
  '22023', null,
  'a row referencing another household''s recipe is refused'
);
reset role;
select results_eq(
  $$ select count(*)::int from public.recipe_versions where recipe_id = 'b0000000-0000-0000-0000-00000000000e' $$,
  $$ values (1) $$,
  'the other household''s recipe gains no version'
);

set local role authenticated;
select throws_ok(
  $$ select public.import_household('30000000-0000-0000-0000-000000000000', '{"format": "basketful-export", "version": 1}') $$,
  '22023', null,
  'a file missing its arrays fails cleanly'
);

select * from finish();
rollback;
