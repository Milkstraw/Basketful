-- P3-06: "Import from export" restores a basketful-export file into an empty
-- household (spec 4.10). Every table write happens here, in one transaction.
--
-- security definer: a restore must write rows RLS would refuse to the caller
-- (a partner's locked original and its ingredients, household tags outside
-- 'other'), so this function does its own membership check and trusts
-- nothing in p_data:
--   * every row gets a fresh id; household_id is always p_household_id;
--   * references are remapped only through ids that appear in the file
--     itself, so a row naming another household's recipe, plan, or version
--     cannot attach to it. A required parent missing from the file (a
--     version's recipe, an ingredient's version, a plan row's plan or recipe)
--     fails the whole import; an optional one (catalog or list store,
--     plan recipe version, based_on_version_id) becomes null;
--   * created_by keeps a user only when that user is a member of the target
--     household, otherwise it becomes the caller. A user-scoped variant whose
--     user is not a member is skipped (with its ingredients) and counted;
--   * global tags resolve by slug (unique among global tags; 0011 moved
--     'vegetarian' from protein to diet, so family is not part of the key),
--     household tags through the file's tag rows. An unresolvable tag is
--     skipped and counted.
--
-- Empty means: no recipes, no plans, no household tags. Stores and the
-- catalog do not count: the backup's stores replace the household's (when
-- the file has any), and its catalog rows are upserted by canonical_name, so
-- a seeded catalog is merged rather than lost. image_path is re-prefixed to
-- p_household_id; the client uploads the objects first and nulls image_path
-- for any it could not upload, so no row points at a missing object.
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
    household_id, canonical_name, aliases, category, is_staple, store_id, purchase_unit, purchase_size
  )
  select p_household_id, x ->> 'canonical_name',
    array(select jsonb_array_elements_text(coalesce(x -> 'aliases', '[]'))),
    coalesce(x ->> 'category', 'Other'), coalesce((x ->> 'is_staple')::boolean, false),
    (v_store_map ->> (x ->> 'store_id'))::uuid, x ->> 'purchase_unit', (x ->> 'purchase_size')::numeric
  from jsonb_array_elements(p_data -> 'ingredient_catalog') x
  on conflict (household_id, canonical_name) do update set
    aliases = excluded.aliases, category = excluded.category, is_staple = excluded.is_staple,
    store_id = excluded.store_id, purchase_unit = excluded.purchase_unit,
    purchase_size = excluded.purchase_size;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('ingredient_catalog', v_n);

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
    is_checked, is_skipped, is_manual, is_staple, is_optional, sources, position, created_at, updated_at
  )
  select (v_plan_map ->> (x ->> 'plan_id'))::uuid, (v_store_map ->> (x ->> 'store_id'))::uuid,
    x ->> 'name', (x ->> 'quantity')::numeric, x ->> 'quantity_display', x ->> 'unit',
    x ->> 'purchase_display', coalesce(x ->> 'category', 'Other'),
    coalesce((x ->> 'is_checked')::boolean, false), coalesce((x ->> 'is_skipped')::boolean, false),
    coalesce((x ->> 'is_manual')::boolean, false), coalesce((x ->> 'is_staple')::boolean, false),
    coalesce((x ->> 'is_optional')::boolean, false),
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
