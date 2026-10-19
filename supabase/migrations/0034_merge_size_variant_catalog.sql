-- #83: "medium carrots" and "carrots" are one ingredient on the grocery list.
--
-- The list now drops leading size and packaging words from an item's name
-- (src/lib/ingredients/normalize.ts, normalizeListName). The catalog, which
-- learned a name for every item the list ever had, still holds the same
-- ingredient twice (`medium carrot` beside `carrot`), with its aisle and store
-- split between them. This merges those entries, in every household, onto the
-- plain name. Recipes are not touched: they keep what they say.
-- Spec: docs/specs/83-list-ignores-sizes.md.
--
-- If the household already has the plain entry, its settings win (a blank one
-- takes the merged entry's) and the merged name (and the merged entry's own
-- aliases) become aliases of it. If it
-- does not, the entry is renamed and keeps its aisle, store, staple flag and
-- purchase unit, with the old name as an alias. Lists already generated are not
-- rewritten; the next generation merges.

-- The same word lists as normalize.ts (LEADING_SIZE_WORDS, PACKAGING_WORDS and
-- its plurals, VARIETY_NOUNS and its plurals, PREP_WORDS). listNameSql.test.ts
-- fails if the two drift apart. Strips leading size and packaging words, in any
-- order, always leaving one word (a size before a variety noun stays: `medium
-- grain rice`; the `of` after packaging goes: `can of tomatoes`); then, only if
-- one was stripped, prep words. A name with neither is returned as it was, so
-- `chopped walnuts` is not a size variant of `walnuts`.
create or replace function public.catalog_plain_name(p_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_words text[] := regexp_split_to_array(btrim(lower(p_name)), '\s+');
  v_sizes constant text[] := array['small', 'medium', 'large', 'jumbo', 'extra-large'];
  v_packaging constant text[] := array[
    'bunch', 'bunches', 'head', 'heads', 'crown', 'crowns', 'stick', 'sticks',
    'block', 'blocks', 'jar', 'jars', 'can', 'cans', 'package', 'packages',
    'bag', 'bags', 'clove', 'cloves'
  ];
  v_varieties constant text[] := array['grain', 'grains', 'curd', 'curds', 'shell', 'shells', 'flake', 'flakes'];
  v_prep constant text[] := array[
    'chopped', 'diced', 'minced', 'sliced', 'grated', 'crushed', 'peeled', 'seeded',
    'cubed', 'halved', 'quartered', 'julienned', 'softened', 'melted', 'packed',
    'fresh', 'freshly', 'finely', 'thinly', 'roughly', 'coarsely', 'lightly'
  ];
  v_stripped boolean := false;
begin
  while array_length(v_words, 1) > 1 loop
    if v_words[1] = 'extra' and v_words[2] = 'large' and array_length(v_words, 1) > 2
       and not v_words[3] = any (v_varieties) then
      v_words := v_words[3:];
    elsif v_words[1] = any (v_sizes) and not v_words[2] = any (v_varieties) then
      v_words := v_words[2:];
    elsif v_words[1] = any (v_packaging) then
      v_words := v_words[2:];
      if array_length(v_words, 1) > 1 and v_words[1] = 'of' then
        v_words := v_words[2:];
      end if;
    else
      exit;
    end if;
    v_stripped := true;
  end loop;

  if not v_stripped then
    return btrim(lower(p_name));
  end if;

  while array_length(v_words, 1) > 1 and v_words[1] = any (v_prep) loop
    v_words := v_words[2:];
  end loop;
  return array_to_string(v_words, ' ');
end;
$$;

-- Merges every size variant in the catalog onto its plain name and says how
-- many entries it merged. Nothing left to merge is a no-op, so it can be run
-- again. Runs across every household as the migration role; households are only
-- ever merged among themselves.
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
           c.purchase_unit, c.purchase_size,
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

-- Not for the app: only the migration role runs these.
revoke execute on function public.catalog_plain_name(text) from public, anon, authenticated;
revoke execute on function public.merge_size_variant_catalog_entries() from public, anon, authenticated;

select public.merge_size_variant_catalog_entries();

select public.record_schema_version(34);
