-- #76: liquids add up in fluid ounces.
--
-- A recipe that says "8 oz" of a liquid means fluid ounces, so it belongs with
-- the cups and millilitres of the same ingredient, not in a separate weight
-- "1 cup + 8 oz". Which ingredients are liquids is the household's choice, so it
-- is a flag on the catalog entry (set in Settings); a list item carries a copy,
-- like is_staple and category, because a list row is a snapshot and is drawn from
-- its stored total at view time. Spec: docs/specs/76-liquid-fl-oz.md.
alter table public.ingredient_catalog add column is_liquid boolean not null default false;
alter table public.plan_items add column is_liquid boolean not null default false;

-- The common liquids, by the last words of the name. Not marked, on purpose:
-- sour cream and ice cream are not liquids, and the owner ticks coconut milk
-- by hand (the issue's own example), as is coconut cream. Powdered and dry milk
-- are not liquids, and neither is anything packed in one ("tuna in oil",
-- "tomatoes in juice"): those are bought and measured by weight. A hyphen counts
-- as a space, so "ice-cream" is excluded like "ice cream".
create or replace function public.is_common_liquid(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(btrim(p_name)) ~ '(^|[ -])(water|milk|buttermilk|cream|half-and-half|half and half|broth|stock|juice|oil|vinegar|wine|beer|soy sauce)$'
    and lower(btrim(p_name)) !~ '(^|[ -])(sour[ -]cream|ice[ -]cream|coconut[ -](milk|cream)|powdered[ -]milk|dry[ -]milk)$'
    and lower(btrim(p_name)) !~ ' in ';
$$;
-- Pure, so signed-in users may call it: set_item_placement runs as the caller.
revoke execute on function public.is_common_liquid(text) from public, anon;
grant execute on function public.is_common_liquid(text) to authenticated;

-- Marks the common liquids in every household, the seed household included, and
-- says how many entries it marked. Only ever sets true, so it can run again.
create or replace function public.mark_common_liquids()
returns integer
language sql
set search_path = ''
as $$
  with marked as (
    update public.ingredient_catalog set is_liquid = true
    where not is_liquid and public.is_common_liquid(canonical_name)
    returning 1
  )
  select count(*)::integer from marked;
$$;
revoke execute on function public.mark_common_liquids() from public, anon, authenticated;

select public.mark_common_liquids();

-- The functions that write these tables, each as it was with one more column:
-- new households start with the liquids marked (seed_household), a list carries
-- the flag (generate_plan_items), a restore keeps both (import_household: a file
-- that states the flag wins, a file from before it leaves an entry's flag alone),
-- and the catalog merge from #83 does not lose a ticked Liquid when it runs
-- again (merge_size_variant_catalog_entries), and an entry the list creates when
-- someone sets an item's aisle is a liquid if its name says so
-- (set_item_placement).
create or replace function public.seed_household(p_household_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.stores (household_id, name, position, is_default)
  values (p_household_id, 'Grocery store', 0, true);

  insert into public.ingredient_catalog (household_id, canonical_name, aliases, category, is_staple, purchase_unit, purchase_size, is_liquid)
  select p_household_id, c.canonical_name, c.aliases::text[], c.category, c.is_staple, c.purchase_unit, c.purchase_size,
    public.is_common_liquid(c.canonical_name)
  from (values
    ('salt', '{"kosher salt","sea salt","table salt"}', 'Spices', true, null, null),
    ('black pepper', '{"pepper","ground black pepper","freshly ground black pepper"}', 'Spices', true, null, null),
    ('olive oil', '{"extra virgin olive oil","extra-virgin olive oil","evoo"}', 'Pantry', true, null, null),
    ('vegetable oil', '{"canola oil","neutral oil","cooking oil"}', 'Pantry', true, null, null),
    ('all-purpose flour', '{"flour","ap flour","plain flour"}', 'Pantry', true, 'lb', 5),
    ('sugar', '{"granulated sugar","white sugar"}', 'Pantry', true, 'lb', 4),
    ('brown sugar', '{"light brown sugar","dark brown sugar"}', 'Pantry', true, null, null),
    ('baking soda', '{"bicarbonate of soda"}', 'Pantry', true, null, null),
    ('baking powder', '{}', 'Pantry', true, null, null),
    ('vanilla extract', '{"vanilla"}', 'Pantry', true, null, null),
    ('soy sauce', '{"shoyu","tamari"}', 'Pantry', true, null, null),
    ('garlic powder', '{}', 'Spices', true, null, null),
    ('onion powder', '{}', 'Spices', true, null, null),
    ('paprika', '{"smoked paprika","sweet paprika"}', 'Spices', true, null, null),
    ('cumin', '{"ground cumin"}', 'Spices', true, null, null),
    ('chili powder', '{}', 'Spices', true, null, null),
    ('oregano', '{"dried oregano"}', 'Spices', true, null, null),
    ('cinnamon', '{"ground cinnamon"}', 'Spices', true, null, null),
    ('red pepper flakes', '{"crushed red pepper","chili flakes"}', 'Spices', true, null, null),
    ('honey', '{}', 'Pantry', true, null, null),
    ('milk', '{"whole milk","2% milk","skim milk"}', 'Dairy & Eggs', false, 'gallon', 0.5),
    ('egg', '{"eggs","large egg","large eggs"}', 'Dairy & Eggs', false, 'dozen', 12),
    ('butter', '{"unsalted butter","salted butter"}', 'Dairy & Eggs', false, 'lb', 1),
    ('heavy cream', '{"heavy whipping cream","whipping cream"}', 'Dairy & Eggs', false, 'pint', 1),
    ('sour cream', '{}', 'Dairy & Eggs', false, null, null),
    ('parmesan', '{"parmesan cheese","parmigiano-reggiano","parmigiano reggiano","grated parmesan"}', 'Dairy & Eggs', false, null, null),
    ('cheddar', '{"cheddar cheese","sharp cheddar","shredded cheddar"}', 'Dairy & Eggs', false, null, null),
    ('mozzarella', '{"mozzarella cheese","shredded mozzarella"}', 'Dairy & Eggs', false, null, null),
    ('green onion', '{"scallion","scallions","spring onion","spring onions"}', 'Produce', false, null, null),
    ('cilantro', '{"fresh cilantro","coriander leaves"}', 'Produce', false, null, null),
    ('bell pepper', '{"capsicum","red bell pepper","green bell pepper","yellow bell pepper"}', 'Produce', false, null, null),
    ('yellow onion', '{"onion","onions"}', 'Produce', false, null, null),
    ('garlic', '{"garlic clove","garlic cloves","clove garlic","cloves garlic"}', 'Produce', false, null, null),
    ('zucchini', '{"courgette"}', 'Produce', false, null, null),
    ('eggplant', '{"aubergine"}', 'Produce', false, null, null),
    ('lime', '{"limes","lime juice"}', 'Produce', false, null, null),
    ('lemon', '{"lemons","lemon juice"}', 'Produce', false, null, null),
    ('ground beef', '{"minced beef","hamburger","lean ground beef"}', 'Meat & Seafood', false, 'lb', 1),
    ('chicken breast', '{"boneless skinless chicken breast","chicken breasts","boneless chicken breast"}', 'Meat & Seafood', false, 'lb', 1),
    ('chicken thigh', '{"boneless skinless chicken thighs","chicken thighs"}', 'Meat & Seafood', false, 'lb', 1),
    ('chickpeas', '{"garbanzo beans","chick peas"}', 'Canned', false, 'can', 1),
    ('black beans', '{}', 'Canned', false, 'can', 1),
    ('diced tomatoes', '{"canned tomatoes","canned diced tomatoes"}', 'Canned', false, 'can', 1),
    ('chicken broth', '{"chicken stock","chicken bouillon"}', 'Canned', false, 'quart', 1),
    ('confectioners sugar', '{"powdered sugar","icing sugar"}', 'Pantry', false, null, null),
    ('rice', '{"white rice","long grain rice","jasmine rice"}', 'Pantry', false, null, null),
    ('tortillas', '{"flour tortillas","corn tortillas","tortilla"}', 'Bakery', false, null, null)
  ) as c (canonical_name, aliases, category, is_staple, purchase_unit, purchase_size);
$$;
revoke execute on function public.seed_household(uuid) from public, anon, authenticated;

create or replace function public.generate_plan_items(p_plan_id uuid, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer := jsonb_array_length(p_items);
  v_ids uuid[] := array_fill(null::uuid, array[greatest(v_count, 1)]);
  v_item jsonb;
  v_id uuid;
  v_pass integer;
  i integer;
begin
  perform 1 from public.plans p where p.id = p_plan_id for update;
  if not found then
    raise exception 'plan % not found', p_plan_id using errcode = 'P0002';
  end if;

  for v_pass in 1..2 loop
    for i in 1..v_count loop
      continue when v_ids[i] is not null;
      v_item := p_items -> (i - 1);
      select it.id into v_id
      from public.plan_items it
      where it.plan_id = p_plan_id
        and not it.is_manual
        and it.name = v_item ->> 'name'
        and (v_pass = 2 or it.store_id is not distinct from (v_item ->> 'store_id')::uuid)
        and it.id <> all (array_remove(v_ids, null))
      order by it.created_at
      limit 1;
      v_ids[i] := v_id;
    end loop;
  end loop;

  for i in 1..v_count loop
    v_item := p_items -> (i - 1);
    if v_ids[i] is null then
      insert into public.plan_items (plan_id, name, is_manual, position)
      values (p_plan_id, v_item ->> 'name', false, i - 1)
      returning id into v_id;
      v_ids[i] := v_id;
    end if;
    update public.plan_items set
      store_id = (v_item ->> 'store_id')::uuid,
      quantity = (v_item ->> 'quantity')::numeric,
      unit = v_item ->> 'unit',
      quantity_display = v_item ->> 'quantity_display',
      purchase_display = v_item ->> 'purchase_display',
      category = coalesce(v_item ->> 'category', 'Other'),
      is_staple = coalesce((v_item ->> 'is_staple')::boolean, false),
      is_liquid = coalesce((v_item ->> 'is_liquid')::boolean, false),
      is_optional = coalesce((v_item ->> 'is_optional')::boolean, false),
      sources = coalesce(v_item -> 'sources', '[]'::jsonb),
      position = i - 1
    where id = v_ids[i];
  end loop;

  delete from public.plan_items it
  where it.plan_id = p_plan_id and not it.is_manual and it.id <> all (array_remove(v_ids, null));

  update public.plans set generated_at = now() where id = p_plan_id;
end;
$$;

revoke execute on function public.generate_plan_items(uuid, jsonb) from public, anon;
grant execute on function public.generate_plan_items(uuid, jsonb) to authenticated;

create or replace function public.import_household(p_household_id uuid, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text;
  v_store_map jsonb;
  v_tag_map jsonb;
  v_recipe_map jsonb;
  v_version_map jsonb;
  v_skipped_versions jsonb;
  v_plan_map jsonb;
  v_default bigint;
  v_counts jsonb := '{}'::jsonb;
  v_n integer;
begin
  if v_uid is null or not exists (
    select 1 from public.household_members m
    where m.household_id = p_household_id and m.user_id = v_uid
  ) then
    raise exception 'not a member of household %', p_household_id using errcode = '42501';
  end if;

  -- Two imports at once: the second waits, then sees a non-empty household.
  perform 1 from public.households h where h.id = p_household_id for update;
  if exists (select 1 from public.recipes r where r.household_id = p_household_id)
     or exists (select 1 from public.plans p where p.household_id = p_household_id)
     or exists (select 1 from public.tags t where t.household_id = p_household_id) then
    raise exception 'household % is not empty', p_household_id using errcode = 'BF409';
  end if;

  -- Shape.
  if jsonb_typeof(p_data) is distinct from 'object'
     or p_data ->> 'format' is distinct from 'basketful-export'
     or coalesce(p_data ->> 'version', '') not in ('1', '2') then
    raise exception 'not a basketful export this version can read' using errcode = '22023';
  end if;
  foreach v_key in array array[
    'stores', 'tags', 'recipes', 'recipe_versions', 'recipe_ingredients', 'recipe_tags',
    'ingredient_catalog', 'plans', 'plan_days', 'plan_recipes', 'plan_items'
  ] loop
    if jsonb_typeof(p_data -> v_key) is distinct from 'array' then
      raise exception 'export is missing the % array', v_key using errcode = '22023';
    end if;
  end loop;
  -- Ids that other rows reference must be present and unique, or remapping is ambiguous.
  foreach v_key in array array['stores', 'tags', 'recipes', 'recipe_versions', 'plans'] loop
    if exists (
      select 1 from jsonb_array_elements(p_data -> v_key) x
      group by x ->> 'id' having x ->> 'id' is null or count(*) > 1
    ) then
      raise exception 'export % has a missing or repeated id', v_key using errcode = '22023';
    end if;
  end loop;

  select coalesce(jsonb_object_agg(x ->> 'id', gen_random_uuid()), '{}') into v_store_map
  from jsonb_array_elements(p_data -> 'stores') x;
  select coalesce(jsonb_object_agg(x ->> 'id', gen_random_uuid()), '{}') into v_tag_map
  from jsonb_array_elements(p_data -> 'tags') x;
  select coalesce(jsonb_object_agg(x ->> 'id', gen_random_uuid()), '{}') into v_recipe_map
  from jsonb_array_elements(p_data -> 'recipes') x;
  select coalesce(jsonb_object_agg(x ->> 'id', gen_random_uuid()), '{}') into v_plan_map
  from jsonb_array_elements(p_data -> 'plans') x;

  -- Household setting that travels with the data.
  update public.households h
  set default_servings = coalesce((p_data #>> '{household,default_servings}')::numeric, h.default_servings)
  where h.id = p_household_id;

  -- Stores: replace. Delete first so the one-default index never sees two.
  if jsonb_array_length(p_data -> 'stores') > 0 then
    delete from public.stores s where s.household_id = p_household_id;
    select coalesce(min(ord) filter (where (x ->> 'is_default')::boolean), min(ord)) into v_default
    from jsonb_array_elements(p_data -> 'stores') with ordinality as t (x, ord);
    insert into public.stores (id, household_id, name, position, is_default, created_at, updated_at)
    select (v_store_map ->> (x ->> 'id'))::uuid, p_household_id, x ->> 'name',
      coalesce((x ->> 'position')::integer, ord::integer - 1), ord = v_default,
      coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
    from jsonb_array_elements(p_data -> 'stores') with ordinality as t (x, ord);
    -- A missing aisle_order keeps the column default.
    update public.stores s
    set aisle_order = array(select jsonb_array_elements_text(x -> 'aisle_order'))
    from jsonb_array_elements(p_data -> 'stores') x
    where s.id = (v_store_map ->> (x ->> 'id'))::uuid and jsonb_typeof(x -> 'aisle_order') = 'array';
  end if;
  v_counts := v_counts || jsonb_build_object('stores', jsonb_array_length(p_data -> 'stores'));

  -- Household tags live in 'other' (tags_insert policy); the file does not get to say otherwise.
  insert into public.tags (id, household_id, family, slug, label, synonyms, created_at, updated_at)
  select (v_tag_map ->> (x ->> 'id'))::uuid, p_household_id, 'other',
    x ->> 'slug', x ->> 'label', array(select jsonb_array_elements_text(coalesce(x -> 'synonyms', '[]'))),
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'tags') x;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('tags', v_n);

  -- Oldest first, so the tint trigger deals colours out in creation order.
  insert into public.recipes (
    id, household_id, source_url, source_url_normalized, source_domain, image_path,
    image_source_url, import_snapshot, imported_at, is_favorite, is_archived, rating, created_by,
    cooked_count, last_cooked_at, created_at, updated_at
  )
  select (v_recipe_map ->> (x ->> 'id'))::uuid, p_household_id, x ->> 'source_url',
    x ->> 'source_url_normalized', x ->> 'source_domain',
    case when nullif(substr(x ->> 'image_path', strpos(x ->> 'image_path', '/') + 1), '') is not null
          and strpos(x ->> 'image_path', '/') > 0
      then p_household_id::text || '/' || substr(x ->> 'image_path', strpos(x ->> 'image_path', '/') + 1)
    end,
    x ->> 'image_source_url', x -> 'import_snapshot', (x ->> 'imported_at')::timestamptz,
    coalesce((x ->> 'is_favorite')::boolean, false), coalesce((x ->> 'is_archived')::boolean, false),
    x ->> 'rating',
    coalesce((select m.user_id from public.household_members m
              where m.household_id = p_household_id and m.user_id = (x ->> 'created_by')::uuid), v_uid),
    coalesce((x ->> 'cooked_count')::integer, 0), (x ->> 'last_cooked_at')::timestamptz,
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'recipes') with ordinality as t (x, ord)
  order by (x ->> 'created_at')::timestamptz nulls last, ord;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('recipes', v_n);

  -- Versions.
  if exists (select 1 from jsonb_array_elements(p_data -> 'recipe_versions') x
             where v_recipe_map ->> (x ->> 'recipe_id') is null) then
    raise exception 'a recipe version belongs to a recipe that is not in the export' using errcode = '22023';
  end if;
  select
    coalesce(jsonb_object_agg(x ->> 'id', gen_random_uuid()) filter (where keep), '{}'),
    coalesce(jsonb_object_agg(x ->> 'id', true) filter (where not keep), '{}')
  into v_version_map, v_skipped_versions
  from (
    select x, (x ->> 'scope') is distinct from 'user' or exists (
      select 1 from public.household_members m
      where m.household_id = p_household_id and m.user_id = (x ->> 'scope_user_id')::uuid
    ) as keep
    from jsonb_array_elements(p_data -> 'recipe_versions') x
  ) v;

  insert into public.recipe_versions (
    id, recipe_id, kind, scope, scope_user_id, title, servings, prep_minutes, cook_minutes,
    instructions, notes, created_by, based_on_version_id, is_locked, created_at, updated_at
  )
  select (v_version_map ->> (x ->> 'id'))::uuid, (v_recipe_map ->> (x ->> 'recipe_id'))::uuid,
    x ->> 'kind', coalesce(x ->> 'scope', 'household'),
    case when x ->> 'scope' = 'user' then (x ->> 'scope_user_id')::uuid end,
    x ->> 'title', (x ->> 'servings')::numeric, (x ->> 'prep_minutes')::integer,
    (x ->> 'cook_minutes')::integer, coalesce(x -> 'instructions', '[]'), x ->> 'notes',
    coalesce((select m.user_id from public.household_members m
              where m.household_id = p_household_id and m.user_id = (x ->> 'created_by')::uuid), v_uid),
    (v_version_map ->> (x ->> 'based_on_version_id'))::uuid,
    coalesce((x ->> 'is_locked')::boolean, false),
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'recipe_versions') x
  where v_version_map ? (x ->> 'id');
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object(
    'recipe_versions', v_n,
    'skipped_versions', (select count(*) from jsonb_object_keys(v_skipped_versions))
  );

  if exists (select 1 from jsonb_array_elements(p_data -> 'recipe_ingredients') x
             where not (v_version_map ? coalesce(x ->> 'version_id', ''))
               and not (v_skipped_versions ? coalesce(x ->> 'version_id', ''))) then
    raise exception 'an ingredient belongs to a version that is not in the export' using errcode = '22023';
  end if;
  -- ponytail: the search_text trigger rebuilds the recipe's document once per
  -- ingredient row; fine for a household library, batch it if imports get slow.
  insert into public.recipe_ingredients (
    version_id, position, section, raw_text, quantity, quantity_max, unit, name, prep_note,
    is_optional, created_at, updated_at
  )
  select (v_version_map ->> (x ->> 'version_id'))::uuid, coalesce((x ->> 'position')::integer, ord::integer - 1),
    x ->> 'section', x ->> 'raw_text', (x ->> 'quantity')::numeric, (x ->> 'quantity_max')::numeric,
    x ->> 'unit', x ->> 'name', x ->> 'prep_note', coalesce((x ->> 'is_optional')::boolean, false),
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'recipe_ingredients') with ordinality as t (x, ord)
  where v_version_map ? (x ->> 'version_id');
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('recipe_ingredients', v_n);

  if exists (select 1 from jsonb_array_elements(p_data -> 'recipe_tags') x
             where v_recipe_map ->> (x ->> 'recipe_id') is null) then
    raise exception 'a recipe tag belongs to a recipe that is not in the export' using errcode = '22023';
  end if;
  insert into public.recipe_tags (recipe_id, tag_id, source, is_suppressed, created_at, updated_at)
  select (v_recipe_map ->> (x ->> 'recipe_id'))::uuid, r.tag_id, coalesce(x ->> 'source', 'auto'),
    coalesce((x ->> 'is_suppressed')::boolean, false),
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'recipe_tags') x
  cross join lateral (
    select case
      when (x ->> 'tag_is_global')::boolean then
        (select g.id from public.tags g where g.household_id is null and g.slug = x ->> 'tag_slug')
      when not (x ->> 'tag_is_global')::boolean then
        coalesce((v_tag_map ->> (x ->> 'tag_id'))::uuid,
                 (select h.id from public.tags h where h.household_id = p_household_id and h.slug = x ->> 'tag_slug'))
    end as tag_id
  ) r
  where r.tag_id is not null
  on conflict (recipe_id, tag_id) do nothing;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object(
    'recipe_tags', v_n,
    'skipped_tags', jsonb_array_length(p_data -> 'recipe_tags') - v_n
  );

  -- Catalog: merge by name, the export's row wins.
  insert into public.ingredient_catalog (
    household_id, canonical_name, aliases, category, is_staple, store_id, purchase_unit, purchase_size, is_liquid
  )
  select p_household_id, x ->> 'canonical_name',
    array(select jsonb_array_elements_text(coalesce(x -> 'aliases', '[]'))),
    coalesce(x ->> 'category', 'Other'), coalesce((x ->> 'is_staple')::boolean, false),
    (v_store_map ->> (x ->> 'store_id'))::uuid, x ->> 'purchase_unit', (x ->> 'purchase_size')::numeric,
    coalesce((x ->> 'is_liquid')::boolean, public.is_common_liquid(x ->> 'canonical_name'))
  from jsonb_array_elements(p_data -> 'ingredient_catalog') x
  on conflict (household_id, canonical_name) do update set
    aliases = excluded.aliases, category = excluded.category, is_staple = excluded.is_staple,
    store_id = excluded.store_id, purchase_unit = excluded.purchase_unit,
    purchase_size = excluded.purchase_size;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('ingredient_catalog', v_n);

  -- The flag: a file that states it wins, and an entry it does not state keeps
  -- what it has (a new one took the common-liquid rule above). So an export from
  -- before this flag cannot wipe a household's liquids, and one that unticked a
  -- Liquid restores it unticked.
  update public.ingredient_catalog c
  set is_liquid = (x ->> 'is_liquid')::boolean
  from jsonb_array_elements(p_data -> 'ingredient_catalog') x
  where c.household_id = p_household_id and c.canonical_name = x ->> 'canonical_name'
    and x ->> 'is_liquid' is not null;

  -- Plans; their seven plan_days come from the insert trigger.
  insert into public.plans (id, household_id, week_start, status, notes, generated_at, created_at, updated_at)
  select (v_plan_map ->> (x ->> 'id'))::uuid, p_household_id, (x ->> 'week_start')::date,
    coalesce(x ->> 'status', 'planning'), x ->> 'notes', (x ->> 'generated_at')::timestamptz,
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'plans') x;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('plans', v_n);

  if exists (
    select 1 from jsonb_array_elements(p_data -> 'plan_days') x where v_plan_map ->> (x ->> 'plan_id') is null
    union all
    select 1 from jsonb_array_elements(p_data -> 'plan_items') x where v_plan_map ->> (x ->> 'plan_id') is null
    union all
    select 1 from jsonb_array_elements(p_data -> 'plan_recipes') x
    where v_plan_map ->> (x ->> 'plan_id') is null or v_recipe_map ->> (x ->> 'recipe_id') is null
  ) then
    raise exception 'a plan row belongs to a plan or recipe that is not in the export' using errcode = '22023';
  end if;

  update public.plan_days d
  set has_meal = coalesce((x ->> 'has_meal')::boolean, true), note = x ->> 'note'
  from jsonb_array_elements(p_data -> 'plan_days') x
  where d.plan_id = (v_plan_map ->> (x ->> 'plan_id'))::uuid and d.day = (x ->> 'day')::smallint;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('plan_days', v_n);

  insert into public.plan_recipes (
    plan_id, recipe_id, version_id, servings_multiplier, day, position, created_at, updated_at
  )
  select (v_plan_map ->> (x ->> 'plan_id'))::uuid, (v_recipe_map ->> (x ->> 'recipe_id'))::uuid,
    (v_version_map ->> (x ->> 'version_id'))::uuid, coalesce((x ->> 'servings_multiplier')::numeric, 1),
    (x ->> 'day')::smallint, coalesce((x ->> 'position')::integer, 0),
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'plan_recipes') x;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('plan_recipes', v_n);

  -- sources is a snapshot, but its recipe and version ids link to the recipe
  -- detail (4.8 sources page), so they are remapped too (null when unknown).
  insert into public.plan_items (
    plan_id, store_id, name, quantity, quantity_display, unit, purchase_display, category,
    is_checked, is_skipped, is_manual, is_staple, is_liquid, is_optional, sources, position, created_at, updated_at
  )
  select (v_plan_map ->> (x ->> 'plan_id'))::uuid, (v_store_map ->> (x ->> 'store_id'))::uuid,
    x ->> 'name', (x ->> 'quantity')::numeric, x ->> 'quantity_display', x ->> 'unit',
    x ->> 'purchase_display', coalesce(x ->> 'category', 'Other'),
    coalesce((x ->> 'is_checked')::boolean, false), coalesce((x ->> 'is_skipped')::boolean, false),
    coalesce((x ->> 'is_manual')::boolean, false), coalesce((x ->> 'is_staple')::boolean, false),
    coalesce((x ->> 'is_liquid')::boolean, false), coalesce((x ->> 'is_optional')::boolean, false),
    coalesce((
      select jsonb_agg(
        s || jsonb_build_object(
          'recipe_id', v_recipe_map -> (s ->> 'recipe_id'),
          'version_id', v_version_map -> (s ->> 'version_id')
        ) order by n)
      from jsonb_array_elements(case when jsonb_typeof(x -> 'sources') = 'array' then x -> 'sources' else '[]' end)
        with ordinality as src (s, n)
      where jsonb_typeof(s) = 'object'
    ), '[]'),
    coalesce((x ->> 'position')::integer, 0),
    coalesce((x ->> 'created_at')::timestamptz, now()), coalesce((x ->> 'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_data -> 'plan_items') x;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('plan_items', v_n);

  return v_counts;
end;
$$;

revoke execute on function public.import_household(uuid, jsonb) from public, anon;
grant execute on function public.import_household(uuid, jsonb) to authenticated;

create or replace function public.merge_size_variant_catalog_entries()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v_target public.ingredient_catalog%rowtype;
  v_merged integer := 0;
begin
  -- Earliest first, so when two variants share a plain name that has no entry,
  -- the earlier one is renamed and the later one merges into it.
  for r in
    select c.id, c.household_id, c.canonical_name, c.aliases, c.category, c.store_id,
           c.purchase_unit, c.purchase_size, c.is_liquid,
           public.catalog_plain_name(c.canonical_name) as plain_name
    from public.ingredient_catalog c
    where public.catalog_plain_name(c.canonical_name) <> c.canonical_name
    order by c.household_id, public.catalog_plain_name(c.canonical_name), c.created_at, c.canonical_name
  loop
    select * into v_target
    from public.ingredient_catalog t
    where t.household_id = r.household_id and t.canonical_name = r.plain_name;

    if not found then
      -- No plain entry: this one becomes it, keeping all its settings.
      update public.ingredient_catalog c
      set canonical_name = r.plain_name,
          aliases = (
            select coalesce(array_agg(a order by o), '{}')
            from (
              select a, min(o) as o
              from unnest(r.aliases || r.canonical_name) with ordinality as u(a, o)
              where a is not null and a <> r.plain_name
              group by a
            ) merged
          )
      where c.id = r.id;
    else
      -- The plain entry's settings win; this name and its aliases join its own.
      -- Where the plain entry has no setting (category still the default, no
      -- store, no purchase unit) it takes the merged entry's, so settings
      -- someone typed in are not lost to a row the list created with defaults.
      update public.ingredient_catalog c
      set category = case when c.category = 'Other' then r.category else c.category end,
          store_id = coalesce(c.store_id, r.store_id),
          purchase_unit = case when c.purchase_unit is null then r.purchase_unit else c.purchase_unit end,
          purchase_size = case when c.purchase_unit is null then r.purchase_size else c.purchase_size end,
          is_liquid = c.is_liquid or r.is_liquid,
          aliases = (
        select coalesce(array_agg(a order by o), '{}')
        from (
          select a, min(o) as o
          from unnest(v_target.aliases || r.aliases || r.canonical_name) with ordinality as u(a, o)
          where a is not null and a <> v_target.canonical_name
          group by a
        ) merged
      )
      where c.id = v_target.id;
      delete from public.ingredient_catalog where id = r.id;
    end if;
    v_merged := v_merged + 1;
  end loop;
  return v_merged;
end;
$$;

create or replace function public.set_item_placement(
  p_item_id uuid,
  p_category text,
  p_store_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_name text;
begin
  update public.plan_items it
  set category = p_category, store_id = p_store_id
  from public.plans p
  where it.id = p_item_id and it.plan_id = p.id
  returning it.name, p.household_id into v_name, v_household_id;

  if v_household_id is null then
    raise exception 'item % not found', p_item_id using errcode = 'P0002';
  end if;

  insert into public.ingredient_catalog (household_id, canonical_name, category, store_id, is_liquid)
  values (v_household_id, v_name, p_category, p_store_id, public.is_common_liquid(v_name))
  on conflict (household_id, canonical_name)
  do update set category = excluded.category, store_id = excluded.store_id;
end;
$$;

revoke execute on function public.set_item_placement(uuid, text, uuid) from public, anon;
grant execute on function public.set_item_placement(uuid, text, uuid) to authenticated;

select public.record_schema_version(35);
