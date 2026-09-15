-- P3-09: curated Basketful recipes (spec 8, Phase 3). A global recipe is a
-- recipes row with household_id null, like the global seed tags. Every
-- signed-in user can read it and its versions, ingredients, and tags; nobody
-- can write any of them through RLS (only migrations, as postgres, load
-- them). "Add to our library" copies one into a household as a normal recipe
-- via save_recipe_version; the copy is not linked back.

alter table public.recipes alter column household_id drop not null;

-- Household recipes only. Every child-table write policy (versions insert and
-- update check, recipe_tags, view prefs) goes through this helper, so it must
-- stay false for a global recipe now that globals are readable. The household
-- check itself still comes from recipes' own policy (security invoker).
create or replace function public.recipe_visible(recipe_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.recipes r where r.id = $1 and r.household_id is not null);
$$;

-- Editable and being-created versions also belong to a household recipe:
-- global versions are readable, so a readable version is no longer enough.
create or replace function public.version_editable(version_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.recipe_versions v
    where v.id = $1
      and not v.is_locked
      and (v.kind = 'variant' or v.created_by = (select auth.uid()))
      and public.recipe_visible(v.recipe_id)
  );
$$;

create or replace function public.version_being_created(version_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.recipe_versions v
    where v.id = $1
      and v.created_by = (select auth.uid())
      and v.created_at = now()
      and public.recipe_visible(v.recipe_id)
  );
$$;

create or replace function public.recipe_is_global(recipe_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.recipes r where r.id = $1 and r.household_id is null);
$$;

-- Read-only: select policies only. recipe_ingredients needs none of its own;
-- its select policy follows version visibility, which now includes globals.
create policy recipes_select_global on public.recipes for select to authenticated
  using (household_id is null);
create policy recipe_versions_select_global on public.recipe_versions for select to authenticated
  using (scope = 'household' and public.recipe_is_global(recipe_id));
create policy recipe_tags_select_global on public.recipe_tags for select to authenticated
  using (public.recipe_is_global(recipe_id));

-- Tints deal round-robin among the globals too, instead of all getting 0.
create or replace function public.assign_recipe_tint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.tint := (select count(*) from public.recipes r
               where r.household_id is not distinct from new.household_id) % 6;
  return new;
end;
$$;

-- "Add to our library": one call, built on save_recipe_version, so the new
-- recipe, its original, ingredients, and tags land in one transaction.
-- security invoker: the global rows are read under the caller's RLS and every
-- write goes through the household policies, so a caller who is not a member
-- of p_household_id fails the recipes insert. Only the original is copied
-- (globals have no variants). Returns the new recipe's id.
create or replace function public.add_curated_recipe(p_recipe_id uuid, p_household_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_version public.recipe_versions%rowtype;
  v_recipe_id uuid;
begin
  select v.* into v_version
  from public.recipe_versions v
  join public.recipes r on r.id = v.recipe_id
  where r.id = p_recipe_id and r.household_id is null and v.kind = 'original';
  if not found then
    raise exception 'curated recipe % not found', p_recipe_id using errcode = 'P0002';
  end if;

  -- save_recipe_version reads only the keys it knows from each object.
  select s.recipe_id into v_recipe_id
  from public.save_recipe_version(
    p_kind => 'original',
    p_version => to_jsonb(v_version),
    p_ingredients => coalesce(
      (select jsonb_agg(to_jsonb(i) order by i.position)
       from public.recipe_ingredients i where i.version_id = v_version.id),
      '[]'::jsonb),
    p_household_id => p_household_id,
    p_tags => coalesce(
      (select jsonb_agg(jsonb_build_object(
         'tag_id', t.tag_id, 'source', t.source, 'is_suppressed', t.is_suppressed))
       from public.recipe_tags t where t.recipe_id = p_recipe_id),
      '[]'::jsonb)
  ) s;
  return v_recipe_id;
end;
$$;

revoke execute on function public.add_curated_recipe(uuid, uuid) from public, anon;
grant execute on function public.add_curated_recipe(uuid, uuid) to authenticated;
