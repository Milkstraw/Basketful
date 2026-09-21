-- P7-03/P7-04: admin RPCs for membership and for moving recipes between
-- households (spec 14 items 2 and 3, 5, 4.6).
--
-- Two gaps close here. Adding an approved user to an existing household was
-- "later work" in spec 5, and creating a household for somebody meant making
-- them do it themselves. Putting a recipe into somebody's library meant
-- writing a migration by hand.
--
-- These functions write into households the caller is not a member of, so RLS
-- cannot be what protects them - is_platform_admin() is. Every one of them:
-- security definer, search_path = '', revoked from public and anon, granted to
-- authenticated, guard on the first line, audit row before it returns.
--
-- The definer wrapper is load-bearing and easy to break from a distance. A
-- security definer function runs as its owner, and a table owner bypasses RLS
-- unless the table is declared `force row level security`. No table in this
-- repo is. If one ever is, every admin write below breaks with an error that
-- will not obviously point back here - which is why
-- 0025_admin_households_recipes.test.sql asserts that an admin can write into
-- a household they are not a member of.

-- How promote detects a duplicate. The spec's two options were this column or
-- a uniqueness check against the audit log; the column is cleaner and makes
-- demote exact. on delete set null: if the source household deletes its own
-- recipe the global survives, just without a back-link.
alter table public.recipes
  add column promoted_from_recipe_id uuid references public.recipes (id) on delete set null;
create unique index recipes_promoted_from_idx on public.recipes (promoted_from_recipe_id)
  where household_id is null;

-- Membership ---------------------------------------------------------------

create or replace function public.admin_add_member(
  p_user_id uuid,
  p_household_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_approved_at timestamptz;
  v_existing uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_role not in ('owner', 'member') then
    raise exception 'role must be owner or member' using errcode = '22023';
  end if;
  if not exists (select 1 from public.households h where h.id = p_household_id) then
    raise exception 'household not found' using errcode = 'P0002';
  end if;

  -- The same row and the same lock create_household takes, so two admins - or
  -- an admin and a self-serve create_household - cannot both get through.
  select a.approved_at into v_approved_at
  from public.account_approvals a where a.user_id = p_user_id
  for update;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  -- Approval is still the gate spec 5 describes. admin_approve_account is how
  -- it is granted, deliberately as a separate act.
  if v_approved_at is null then
    raise exception 'account is not approved' using errcode = '42501';
  end if;

  select m.household_id into v_existing
  from public.household_members m where m.user_id = p_user_id;
  if found and v_existing <> p_household_id then
    raise exception 'already in a household' using errcode = 'BF409';
  end if;

  -- An existing membership is a no-op that still logs.
  insert into public.household_members (household_id, user_id, role)
  values (p_household_id, p_user_id, p_role)
  on conflict (household_id, user_id) do nothing;

  perform public.admin_log('add_member', p_household_id, p_user_id,
    jsonb_build_object('role', p_role));
end;
$$;
revoke execute on function public.admin_add_member(uuid, uuid, text) from public, anon;
grant execute on function public.admin_add_member(uuid, uuid, text) to authenticated;

-- seed_household is the same call create_household makes, so an admin-made
-- household is the same starting point as a self-made one rather than a second
-- copy of the starter data.
create or replace function public.admin_create_household_for(p_user_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_approved_at timestamptz;
  v_household_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select a.approved_at into v_approved_at
  from public.account_approvals a where a.user_id = p_user_id
  for update;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  if v_approved_at is null then
    raise exception 'account is not approved' using errcode = '42501';
  end if;
  if exists (select 1 from public.household_members m where m.user_id = p_user_id) then
    raise exception 'already in a household' using errcode = 'BF409';
  end if;

  insert into public.households (name)
  values (coalesce(nullif(btrim(p_name), ''), 'Home'))
  returning id into v_household_id;
  insert into public.household_members (household_id, user_id, role)
  values (v_household_id, p_user_id, 'owner');
  perform public.seed_household(v_household_id);

  perform public.admin_log('create_household', v_household_id, p_user_id, '{}'::jsonb);
  return v_household_id;
end;
$$;
revoke execute on function public.admin_create_household_for(uuid, text) from public, anon;
grant execute on function public.admin_create_household_for(uuid, text) to authenticated;

create or replace function public.admin_set_role(
  p_user_id uuid,
  p_household_id uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_role not in ('owner', 'member') then
    raise exception 'role must be owner or member' using errcode = '22023';
  end if;

  perform 1 from public.household_members m
  where m.user_id = p_user_id and m.household_id = p_household_id
  for update;
  if not found then
    raise exception 'membership not found' using errcode = 'P0002';
  end if;

  update public.household_members m set role = p_role
  where m.user_id = p_user_id and m.household_id = p_household_id;

  perform public.admin_log('set_role', p_household_id, p_user_id,
    jsonb_build_object('role', p_role));
end;
$$;
revoke execute on function public.admin_set_role(uuid, uuid, text) from public, anon;
grant execute on function public.admin_set_role(uuid, uuid, text) to authenticated;

-- Removing a member is not a delete. Nothing has a foreign key to
-- household_members (checked: 0001 declares it, and no later migration points
-- at it), so this row goes and the household's recipes, plans, stores and
-- catalog stay exactly where they are - including when it was the last member.
-- A household with no member is not an error: the data is there for whoever is
-- added next.
create or replace function public.admin_remove_member(p_user_id uuid, p_household_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  perform 1 from public.household_members m
  where m.user_id = p_user_id and m.household_id = p_household_id
  for update;
  if not found then
    raise exception 'membership not found' using errcode = 'P0002';
  end if;

  delete from public.household_members m
  where m.user_id = p_user_id and m.household_id = p_household_id;

  perform public.admin_log('remove_member', p_household_id, p_user_id, '{}'::jsonb);
end;
$$;
revoke execute on function public.admin_remove_member(uuid, uuid) from public, anon;
grant execute on function public.admin_remove_member(uuid, uuid) to authenticated;

-- Recipes ------------------------------------------------------------------

-- The body admin_copy_recipe and admin_promote_recipe share: promote is a copy
-- with a null target. One place for the variant refusal, one for the
-- ingredient ordering, one for save_recipe_version's parameter shape.
-- Internal, and not granted to anyone.
--
-- Two traps in save_recipe_version decide whether the copy is usable, and both
-- are handled here:
--   * created_by is auth.uid(), so an admin-made copy is authored by the
--     admin - and version_editable (0019) wants `kind = 'variant' or
--     created_by = auth.uid()`, so nobody in the target could edit the
--     original they were just given. Fixed below with one update. Adding a
--     p_created_by parameter to save_recipe_version would also work and is a
--     much bigger blast radius for no gain.
--   * is_locked is `(p_recipe ->> 'source_url') is not null`, so copying an
--     imported recipe lands a locked original. That is not worked around: it
--     is the same rule the household's own imports live under, and the target
--     edits by making a variant. source_url is carried so provenance survives.
--
-- image_path is not carried, and save_recipe_version does not copy it either:
-- recipes.image_path points into the recipe-images bucket behind path-prefix
-- RLS (0003), so the target would get a path it cannot read. Copying storage
-- objects is not something a migration should be doing.
create or replace function public.admin_copy_version_into(
  p_version_id uuid,
  p_target_household_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.recipe_versions%rowtype;
  v_recipe public.recipes%rowtype;
  v_new_recipe_id uuid;
  v_owner uuid;
begin
  select * into v_version from public.recipe_versions v where v.id = p_version_id;
  if not found then
    raise exception 'recipe version not found' using errcode = 'P0002';
  end if;
  -- A copy starts life as an original, and globals have no variants (0019).
  -- Asking for a variant - of a locked original or any other - is refused
  -- outright rather than quietly copied as somebody's original.
  if v_version.kind <> 'original' then
    raise exception 'only an original version can be copied' using errcode = '42501';
  end if;
  select * into v_recipe from public.recipes r where r.id = v_version.recipe_id;

  -- save_recipe_version reads only the keys it knows from each object.
  select s.recipe_id into v_new_recipe_id
  from public.save_recipe_version(
    p_kind => 'original',
    p_version => to_jsonb(v_version),
    p_ingredients => coalesce(
      (select jsonb_agg(to_jsonb(i) order by i.position)
       from public.recipe_ingredients i where i.version_id = v_version.id),
      '[]'::jsonb),
    p_household_id => p_target_household_id,
    p_recipe => jsonb_build_object(
      'source_url', v_recipe.source_url,
      'source_url_normalized', v_recipe.source_url_normalized,
      'source_domain', v_recipe.source_domain,
      'image_source_url', v_recipe.image_source_url,
      'import_snapshot', v_recipe.import_snapshot,
      'imported_at', v_recipe.imported_at),
    -- Tags are global vocabulary and copy across unchanged. A household's own
    -- "Other" tag is scoped to it (0002), so the target could not see it -
    -- skip those rather than leaking a row the target cannot resolve.
    p_tags => coalesce(
      (select jsonb_agg(jsonb_build_object(
         'tag_id', rt.tag_id, 'source', rt.source, 'is_suppressed', rt.is_suppressed))
       from public.recipe_tags rt
       join public.tags t on t.id = rt.tag_id
       where rt.recipe_id = v_recipe.id and t.household_id is null),
      '[]'::jsonb)
  ) s;

  -- The created_by fix. Only for a household target (a global is editable by
  -- nobody) and only when the new original is unlocked - the locked-original
  -- trigger (0002, 0021) refuses any other change to a locked row, and an
  -- imported copy is locked by design.
  if p_target_household_id is not null then
    select m.user_id into v_owner from public.household_members m
    where m.household_id = p_target_household_id
    order by (m.role = 'owner') desc, m.created_at
    limit 1;
    if v_owner is not null then
      update public.recipe_versions v set created_by = v_owner
      where v.recipe_id = v_new_recipe_id and v.kind = 'original' and not v.is_locked;
    end if;
  end if;

  return v_new_recipe_id;
end;
$$;
revoke execute on function public.admin_copy_version_into(uuid, uuid) from public, anon, authenticated;

create or replace function public.admin_copy_recipe(p_recipe_id uuid, p_target_household_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_household_id uuid;
  v_source_url text;
  v_version_id uuid;
  v_new_recipe_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if not exists (select 1 from public.households h where h.id = p_target_household_id) then
    raise exception 'household not found' using errcode = 'P0002';
  end if;

  -- The original, not a view preference: an admin has no view preference in
  -- somebody else's household.
  select r.household_id, r.source_url_normalized, v.id
    into v_source_household_id, v_source_url, v_version_id
  from public.recipes r
  join public.recipe_versions v on v.recipe_id = r.id and v.kind = 'original'
  where r.id = p_recipe_id;
  if not found then
    raise exception 'recipe not found' using errcode = 'P0002';
  end if;

  -- The target's own import dedupe (recipes_source_url_idx, one recipe per url
  -- per household) applies to a copy as much as to an import, whether the
  -- target got that url from an earlier copy or imported it itself. Say so in
  -- the vocabulary the rest of the app uses instead of letting a raw 23505
  -- out. A manual recipe has no url and copies as often as the admin likes.
  if v_source_url is not null and exists (
    select 1 from public.recipes r
    where r.household_id = p_target_household_id and r.source_url_normalized = v_source_url
  ) then
    raise exception 'the target household already has this recipe' using errcode = 'BF409';
  end if;

  v_new_recipe_id := public.admin_copy_version_into(v_version_id, p_target_household_id);

  -- Never copy across without naming the source household.
  perform public.admin_log('copy_recipe', p_target_household_id, null, jsonb_build_object(
    'source_household_id', v_source_household_id,
    'source_recipe_id', p_recipe_id,
    'new_recipe_id', v_new_recipe_id));
  return v_new_recipe_id;
end;
$$;
revoke execute on function public.admin_copy_recipe(uuid, uuid) from public, anon;
grant execute on function public.admin_copy_recipe(uuid, uuid) to authenticated;

-- Promote copies rather than moves, so the household that wrote it keeps its
-- own. The copy gets household_id null and joins the global set every
-- household already reaches through the library's Basketful filter and "Add to
-- our library" (P3-09, unchanged).
create or replace function public.admin_promote_recipe(p_recipe_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_household_id uuid;
  v_version_id uuid;
  v_new_recipe_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  -- for update on the source: two promotes of the same recipe queue here, so
  -- the duplicate guard below cannot let both through.
  select r.household_id into v_source_household_id
  from public.recipes r where r.id = p_recipe_id
  for update;
  if not found then
    raise exception 'recipe not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.recipes g
             where g.household_id is null and g.promoted_from_recipe_id = p_recipe_id) then
    raise exception 'already promoted' using errcode = 'BF409';
  end if;

  select v.id into v_version_id from public.recipe_versions v
  where v.recipe_id = p_recipe_id and v.kind = 'original';
  if not found then
    raise exception 'recipe not found' using errcode = 'P0002';
  end if;

  v_new_recipe_id := public.admin_copy_version_into(v_version_id, null);
  update public.recipes r set promoted_from_recipe_id = p_recipe_id where r.id = v_new_recipe_id;

  perform public.admin_log('promote_recipe', v_source_household_id, null, jsonb_build_object(
    'source_recipe_id', p_recipe_id,
    'new_recipe_id', v_new_recipe_id));
  return v_new_recipe_id;
end;
$$;
revoke execute on function public.admin_promote_recipe(uuid) from public, anon;
grant execute on function public.admin_promote_recipe(uuid) to authenticated;

-- Takes either the global's id or the id of the household recipe it was
-- promoted from, because the screen that calls this is looking at the second
-- and the RPC that made it returned the first.
--
-- A household that already copied the global via "Add to our library" keeps
-- its copy: the copy is not linked back (0019). Deleting the recipes row is
-- also what lets a locked original go - 0021 lets the cascade through once the
-- recipe is gone, so this works for a promoted import too.
create or replace function public.admin_demote_recipe(p_recipe_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_global_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select r.id into v_global_id from public.recipes r
  where r.household_id is null
    and (r.id = p_recipe_id or r.promoted_from_recipe_id = p_recipe_id)
  order by (r.id = p_recipe_id) desc
  limit 1;
  if not found then
    raise exception 'curated recipe not found' using errcode = 'P0002';
  end if;

  delete from public.recipes r where r.id = v_global_id;

  perform public.admin_log('demote_recipe', null, null, jsonb_build_object(
    'recipe_id', v_global_id));
end;
$$;
revoke execute on function public.admin_demote_recipe(uuid) from public, anon;
grant execute on function public.admin_demote_recipe(uuid) to authenticated;
