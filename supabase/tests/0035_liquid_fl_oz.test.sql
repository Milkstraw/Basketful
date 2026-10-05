-- #76: the Liquid flag on catalog entries and list items, the backfill that marks
-- the common liquids, and the three functions that carry it.
-- Spec: docs/specs/76-liquid-fl-oz.md.
--
-- Fixtures only: the local database is shared, so every read is scoped to them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- The columns.
select has_column('public', 'ingredient_catalog', 'is_liquid', 'the catalog has the flag');
select col_type_is('public', 'ingredient_catalog', 'is_liquid', 'boolean', 'a boolean');
select col_not_null('public', 'ingredient_catalog', 'is_liquid', 'never null');
select col_default_is('public', 'ingredient_catalog', 'is_liquid', 'false', 'false by default');
select has_column('public', 'plan_items', 'is_liquid', 'a list item has the flag');
select col_not_null('public', 'plan_items', 'is_liquid', 'never null');
select col_default_is('public', 'plan_items', 'is_liquid', 'false', 'false by default');

-- What counts as a common liquid, by name.
select is(
  (select array_agg(n order by n) from unnest(array[
    'water', 'milk', 'whole milk', 'buttermilk', 'heavy cream', 'half-and-half', 'half and half',
    'chicken broth', 'bone broth', 'beef stock', 'orange juice', 'olive oil', 'sesame oil',
    'red wine vinegar', 'white wine', 'beer', 'soy sauce', 'sparkling water', 'cream'
  ]) as n where public.is_common_liquid(n)),
  (select array_agg(n order by n) from unnest(array[
    'water', 'milk', 'whole milk', 'buttermilk', 'heavy cream', 'half-and-half', 'half and half',
    'chicken broth', 'bone broth', 'beef stock', 'orange juice', 'olive oil', 'sesame oil',
    'red wine vinegar', 'white wine', 'beer', 'soy sauce', 'sparkling water', 'cream'
  ]) as n),
  'the issue''s liquids, and their usual forms, are liquid'
);
select is(
  (select array_agg(n order by n) from unnest(array[
    'sour cream', 'ice cream', 'coconut milk', 'powdered milk', 'dry milk', 'butter', 'rice',
    'cream cheese', 'stock cube', 'foil', 'water chestnut', 'cheddar', 'oilcloth', 'flour',
    'tuna in oil', 'tomatoes in juice', 'sardines packed in water', 'ice-cream', 'sour-cream',
    'coconut cream', 'dry-milk'
  ]) as n where public.is_common_liquid(n)),
  null,
  'sour cream, ice cream (hyphenated too), coconut milk and cream, dry milk, things packed in a liquid, and everything else are not'
);
select is(public.is_common_liquid('  Olive Oil '), true, 'case and spaces do not matter');

-- Fixtures: House A and House B, and a member of each.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.stores (id, household_id, name, position, is_default) values
  ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', 'Winco', 0, true);

-- An existing catalog, before the backfill: nothing is marked yet.
insert into public.ingredient_catalog (household_id, canonical_name) values
  ('10000000-0000-0000-0000-000000000000', 'water'),
  ('10000000-0000-0000-0000-000000000000', 'milk'),
  ('10000000-0000-0000-0000-000000000000', 'chicken broth'),
  ('10000000-0000-0000-0000-000000000000', 'beef stock'),
  ('10000000-0000-0000-0000-000000000000', 'olive oil'),
  ('10000000-0000-0000-0000-000000000000', 'white wine vinegar'),
  ('10000000-0000-0000-0000-000000000000', 'sour cream'),
  ('10000000-0000-0000-0000-000000000000', 'coconut milk'),
  ('10000000-0000-0000-0000-000000000000', 'butter'),
  ('10000000-0000-0000-0000-000000000000', 'rice'),
  ('10000000-0000-0000-0000-000000000000', 'tuna in oil'),
  ('20000000-0000-0000-0000-000000000000', 'water');
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id in ('10000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000') and is_liquid),
  0,
  'a new entry is not a liquid'
);

-- The migration's own backfill, run again: it marks what is new and nothing twice.
select cmp_ok(public.mark_common_liquids(), '>=', 7, 'the backfill reports what it marked');
select is(public.mark_common_liquids(), 0, 'and a second run has nothing left to mark');

select is(
  (select array_agg(canonical_name order by canonical_name) from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and is_liquid),
  array['beef stock', 'chicken broth', 'milk', 'olive oil', 'water', 'white wine vinegar'],
  'water, milk, broth, stock, oil and vinegar are marked, in every household'
);
select is(
  (select array_agg(canonical_name order by canonical_name) from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and not is_liquid),
  array['butter', 'coconut milk', 'rice', 'sour cream', 'tuna in oil'],
  'and nothing else changes: not tuna in oil, sour cream or coconut milk'
);
select is(
  (select is_liquid from public.ingredient_catalog
   where household_id = '20000000-0000-0000-0000-000000000000' and canonical_name = 'water'),
  true,
  'including another household'
);

-- The seed household was marked by the migration: its liquids and only its liquids.
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '11111111-1111-1111-1111-111111111111' and canonical_name = 'milk' and is_liquid),
  1,
  'the seed household''s milk is a liquid'
);
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '11111111-1111-1111-1111-111111111111'
     and canonical_name in ('sour cream', 'butter', 'egg', 'rice', 'all-purpose flour') and is_liquid),
  0,
  'and its sour cream, butter, egg, rice and flour are not'
);

-- A new household starts with the starter liquids marked.
insert into public.households (id, name) values ('30000000-0000-0000-0000-000000000000', 'House C');
select public.seed_household('30000000-0000-0000-0000-000000000000');
select is(
  (select array_agg(canonical_name order by canonical_name) from public.ingredient_catalog
   where household_id = '30000000-0000-0000-0000-000000000000' and is_liquid),
  array['chicken broth', 'heavy cream', 'milk', 'olive oil', 'soy sauce', 'vegetable oil'],
  'seed_household marks the starter set''s liquids'
);
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '30000000-0000-0000-0000-000000000000' and canonical_name = 'sour cream' and not is_liquid),
  1,
  'and leaves sour cream alone'
);

-- A member of one household cannot flip a flag in another.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*)::int from public.ingredient_catalog where household_id = '20000000-0000-0000-0000-000000000000'),
  0,
  'another household''s catalog is not even visible'
);
with changed as (
  update public.ingredient_catalog set is_liquid = false
  where household_id = '20000000-0000-0000-0000-000000000000' returning 1
)
select is((select count(*)::int from changed), 0, 'so there is no row to unmark');
-- Their own is theirs to change.
with changed as (
  update public.ingredient_catalog set is_liquid = true
  where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'coconut milk' returning 1
)
select is((select count(*)::int from changed), 1, 'a member can tick Liquid on their own entry');
reset role;
select is(
  (select is_liquid from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'coconut milk'),
  true,
  'and it stays ticked'
);
select is(
  (select is_liquid from public.ingredient_catalog
   where household_id = '20000000-0000-0000-0000-000000000000' and canonical_name = 'water'),
  true,
  'while the other household''s flag is as it was'
);

-- The word rule is pure: a member may call it, anon may not.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select is(public.is_common_liquid('milk'), true, 'a member can call is_common_liquid');
reset role;
set local role anon;
select throws_ok($$ select public.is_common_liquid('milk') $$, '42501', null, 'anon cannot call is_common_liquid');
reset role;

-- generate_plan_items writes the flag, and a list item defaults to not liquid.
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000000', '2026-10-04');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ select public.generate_plan_items('30000000-0000-0000-0000-0000000000a1', '[
       {"name": "milk", "store_id": "60000000-0000-0000-0000-00000000000a", "quantity": 48, "unit": "fl oz",
        "quantity_display": "48 fl oz", "category": "Dairy & Eggs", "is_liquid": true},
       {"name": "flour", "store_id": "60000000-0000-0000-0000-00000000000a", "quantity": 1, "unit": "cup",
        "quantity_display": "1 cup", "category": "Pantry"}
     ]'::jsonb) $$,
  'a list is written'
);
reset role;
select results_eq(
  $$ select name, is_liquid from public.plan_items where plan_id = '30000000-0000-0000-0000-0000000000a1' order by name $$,
  $$ values ('flour', false), ('milk', true) $$,
  'the item carries the flag, and one without it is not liquid'
);
-- Regenerating without the flag turns it off: the list says what the catalog said then.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.generate_plan_items('30000000-0000-0000-0000-0000000000a1', '[
  {"name": "milk", "store_id": "60000000-0000-0000-0000-00000000000a", "quantity": 1, "unit": "cup",
   "quantity_display": "1 cup", "category": "Dairy & Eggs", "is_liquid": false}
]'::jsonb);
reset role;
select is(
  (select is_liquid from public.plan_items where plan_id = '30000000-0000-0000-0000-0000000000a1' and name = 'milk'),
  false,
  'a regenerated item takes the flag the new list gives it'
);
insert into public.plan_items (plan_id, name, is_manual) values ('30000000-0000-0000-0000-0000000000a1', 'paper towels', true);
select is(
  (select is_liquid from public.plan_items where plan_id = '30000000-0000-0000-0000-0000000000a1' and name = 'paper towels'),
  false,
  'a hand-added item is not liquid'
);

-- An entry the list creates when someone sets an item's aisle is a liquid if its
-- name says so; one that already exists keeps its own flag.
insert into public.plan_items (id, plan_id, store_id, name, is_manual) values
  ('70000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1',
   '60000000-0000-0000-0000-00000000000a', 'oat milk', false),
  ('70000000-0000-0000-0000-0000000000a2', '30000000-0000-0000-0000-0000000000a1',
   '60000000-0000-0000-0000-00000000000a', 'tuna in oil', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select public.set_item_placement('70000000-0000-0000-0000-0000000000a1', 'Dairy & Eggs', '60000000-0000-0000-0000-00000000000a');
select public.set_item_placement('70000000-0000-0000-0000-0000000000a2', 'Canned', '60000000-0000-0000-0000-00000000000a');
select public.set_item_placement('70000000-0000-0000-0000-0000000000a1', 'Beverages', '60000000-0000-0000-0000-00000000000a');
reset role;
select results_eq(
  $$ select canonical_name, is_liquid, category from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name in ('oat milk', 'tuna in oil')
     order by canonical_name $$,
  $$ values ('oat milk', true, 'Beverages'), ('tuna in oil', false, 'Canned') $$,
  'setting an item''s aisle creates a liquid entry for oat milk, not for tuna in oil, and changing it again leaves the flag'
);
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'oat milk'),
  1,
  'and one entry, not two'
);

-- A restore keeps both flags.
insert into public.household_members (household_id, user_id, role) values
  ('30000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner');
create temp table payload (data jsonb);
grant select on payload to authenticated;
create temp table result (data jsonb);
grant all on result to authenticated;
insert into payload values ($json$
{
  "format": "basketful-export", "version": 2,
  "household": {"id": "30000000-0000-0000-0000-000000000000"},
  "stores": [{"id": "00000000-0000-0000-0000-0000000005a1", "name": "Winco", "position": 0, "is_default": true}],
  "tags": [], "recipes": [], "recipe_versions": [], "recipe_ingredients": [], "recipe_tags": [],
  "ingredient_catalog": [
    {"canonical_name": "stock cubes", "category": "Pantry", "is_liquid": false},
    {"canonical_name": "apple cider", "category": "Beverages", "is_liquid": true},
    {"canonical_name": "oat milk", "category": "Dairy & Eggs"},
    {"canonical_name": "milk", "category": "Dairy & Eggs"},
    {"canonical_name": "chicken broth", "category": "Canned", "is_liquid": false},
    {"canonical_name": "tuna in oil", "category": "Canned"}
  ],
  "plans": [{"id": "00000000-0000-0000-0000-0000000003a1", "week_start": "2026-11-01", "status": "shopping"}],
  "plan_days": [], "plan_recipes": [],
  "plan_items": [
    {"plan_id": "00000000-0000-0000-0000-0000000003a1", "name": "apple cider", "quantity": 16, "unit": "fl oz", "is_liquid": true},
    {"plan_id": "00000000-0000-0000-0000-0000000003a1", "name": "stock cubes"}
  ]
}
$json$);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ insert into result select public.import_household('30000000-0000-0000-0000-000000000000', (select data from payload)) $$,
  'a restore runs'
);
reset role;
select results_eq(
  $$ select canonical_name, is_liquid from public.ingredient_catalog
     where household_id = '30000000-0000-0000-0000-000000000000'
       and canonical_name in ('stock cubes', 'apple cider', 'oat milk', 'tuna in oil') order by canonical_name $$,
  $$ values ('apple cider', true), ('oat milk', true), ('stock cubes', false), ('tuna in oil', false) $$,
  'a new entry keeps its flag; one the file does not flag takes the common-liquid rule'
);
select results_eq(
  $$ select i.name, i.is_liquid from public.plan_items i join public.plans p on p.id = i.plan_id
     where p.household_id = '30000000-0000-0000-0000-000000000000' and p.week_start = '2026-11-01' order by i.name $$,
  $$ values ('apple cider', true), ('stock cubes', false) $$,
  'and so do the list items'
);
-- An entry the file does not flag keeps its own flag, and one that says false is
-- restored unticked: an old export cannot wipe a household's liquids, and an owner's
-- unticked Liquid survives a restore.
select results_eq(
  $$ select canonical_name, is_liquid from public.ingredient_catalog
     where household_id = '30000000-0000-0000-0000-000000000000'
       and canonical_name in ('milk', 'chicken broth', 'heavy cream') order by canonical_name $$,
  $$ values ('chicken broth', false), ('heavy cream', true), ('milk', true) $$,
  'milk (no flag in the file) and heavy cream (not in it) stay liquid; chicken broth, which the file says is not, is restored unticked'
);

-- The catalog merge from #83 does not lose a ticked Liquid when it merges.
insert into public.ingredient_catalog (household_id, canonical_name, is_liquid, created_at) values
  ('20000000-0000-0000-0000-000000000000', 'beef stock', false, '2026-01-01'),
  ('20000000-0000-0000-0000-000000000000', 'large beef stock', true, '2026-01-02'),
  ('20000000-0000-0000-0000-000000000000', 'jar vinegar', true, '2026-01-02'),
  ('20000000-0000-0000-0000-000000000000', 'medium rice', false, '2026-01-02');
select cmp_ok(public.merge_size_variant_catalog_entries(), '>=', 3, 'the size merge runs again');
select results_eq(
  $$ select canonical_name, is_liquid from public.ingredient_catalog
     where household_id = '20000000-0000-0000-0000-000000000000'
       and canonical_name in ('beef stock', 'vinegar', 'rice', 'large beef stock', 'jar vinegar', 'medium rice')
     order by canonical_name $$,
  $$ values ('beef stock', true), ('rice', false), ('vinegar', true) $$,
  'a ticked variant ticks the plain entry it merges into, and a renamed one keeps its own flag'
);

select * from finish();
rollback;
