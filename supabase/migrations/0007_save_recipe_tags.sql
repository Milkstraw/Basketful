-- P1-06: save_recipe_version also writes the recipe's tag rows, so creating a
-- recipe from the manual form is one transaction (CLAUDE.md: multi-table
-- writes go through RPC functions). Detection stays in the client; p_tags is
-- the resulting rows [{tag_id, source, is_suppressed}] and replaces the
-- recipe's tags wholesale. Everything else is unchanged from 0006.

drop function public.save_recipe_version(text, jsonb, jsonb, uuid, uuid, jsonb, timestamptz);

create or replace function public.save_recipe_version(
  p_kind text,
  p_version jsonb,
  p_ingredients jsonb,
  p_recipe_id uuid default null,
  p_household_id uuid default null,
  p_recipe jsonb default null,
  p_expected_updated_at timestamptz default null,
  p_tags jsonb default null
)
returns table (recipe_id uuid, version_id uuid, version_updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_recipe_id uuid := p_recipe_id;
  v_version public.recipe_versions%rowtype;
  v_scope text;
  v_scope_user uuid;
  v_rows integer;
begin
  if p_kind not in ('original', 'variant') then
    raise exception 'p_kind must be original or variant' using errcode = '22023';
  end if;
  if jsonb_typeof(p_ingredients) is distinct from 'array' then
    raise exception 'p_ingredients must be a json array' using errcode = '22023';
  end if;

  -- Create: recipe container plus its original.
  if v_recipe_id is null then
    if p_kind <> 'original' then
      raise exception 'a new recipe starts with its original' using errcode = '22023';
    end if;
    insert into public.recipes (
      household_id, created_by, source_url, source_url_normalized, source_domain,
      image_source_url, import_snapshot, imported_at
    )
    values (
      p_household_id, v_uid, p_recipe ->> 'source_url', p_recipe ->> 'source_url_normalized',
      p_recipe ->> 'source_domain', p_recipe ->> 'image_source_url', p_recipe -> 'import_snapshot',
      (p_recipe ->> 'imported_at')::timestamptz
    )
    returning id into v_recipe_id;

    insert into public.recipe_versions (
      recipe_id, kind, scope, title, servings, prep_minutes, cook_minutes, instructions,
      notes, created_by, is_locked
    )
    values (
      v_recipe_id, 'original', 'household', p_version ->> 'title',
      (p_version ->> 'servings')::numeric, (p_version ->> 'prep_minutes')::integer,
      (p_version ->> 'cook_minutes')::integer, coalesce(p_version -> 'instructions', '[]'::jsonb),
      p_version ->> 'notes', v_uid, (p_recipe ->> 'source_url') is not null
    )
    returning * into v_version;

  else
    -- Existing recipe: find the target version. No FOR UPDATE: under RLS that
    -- also requires the update policy, which would hide a version the caller
    -- can see but not edit. The update below re-checks updated_at instead.
    if p_kind = 'original' then
      select * into v_version from public.recipe_versions v
      where v.recipe_id = v_recipe_id and v.kind = 'original';
      if not found then
        raise exception 'recipe % not found', v_recipe_id using errcode = 'P0002';
      end if;
    else
      select coalesce(s.edit_scope, 'household') into v_scope
      from (select 1) as one
      left join public.user_settings s on s.user_id = v_uid;
      v_scope_user := case when v_scope = 'user' then v_uid end;

      select * into v_version from public.recipe_versions v
      where v.recipe_id = v_recipe_id and v.kind = 'variant'
        and v.scope = v_scope and v.scope_user_id is not distinct from v_scope_user;
    end if;

    if v_version.id is not null
      and p_expected_updated_at is not null
      and v_version.updated_at is distinct from p_expected_updated_at then
      raise exception 'someone else saved first' using errcode = 'BF409';
    end if;

    if v_version.id is null then
      insert into public.recipe_versions (
        recipe_id, kind, scope, scope_user_id, title, servings, prep_minutes, cook_minutes,
        instructions, notes, created_by, based_on_version_id
      )
      values (
        v_recipe_id, 'variant', v_scope, v_scope_user, p_version ->> 'title',
        (p_version ->> 'servings')::numeric, (p_version ->> 'prep_minutes')::integer,
        (p_version ->> 'cook_minutes')::integer, coalesce(p_version -> 'instructions', '[]'::jsonb),
        p_version ->> 'notes', v_uid, (p_version ->> 'based_on_version_id')::uuid
      )
      returning * into v_version;
    else
      update public.recipe_versions v set
        title = p_version ->> 'title',
        servings = (p_version ->> 'servings')::numeric,
        prep_minutes = (p_version ->> 'prep_minutes')::integer,
        cook_minutes = (p_version ->> 'cook_minutes')::integer,
        instructions = coalesce(p_version -> 'instructions', '[]'::jsonb),
        notes = p_version ->> 'notes',
        based_on_version_id = coalesce((p_version ->> 'based_on_version_id')::uuid, v.based_on_version_id)
      where v.id = v_version.id
        and (p_expected_updated_at is null or v.updated_at = p_expected_updated_at)
      returning * into v_version;
      get diagnostics v_rows = row_count;
      -- Zero rows: either someone saved in between, or RLS filtered an update
      -- the caller may not make.
      if v_rows = 0 then
        if p_expected_updated_at is not null and exists (
          select 1 from public.recipe_versions v
          where v.id = v_version.id and v.updated_at <> p_expected_updated_at
        ) then
          raise exception 'someone else saved first' using errcode = 'BF409';
        end if;
        raise exception 'this version cannot be edited by you' using errcode = '42501';
      end if;
    end if;

    -- Re-import (service_role) refreshes the container's import fields.
    if p_recipe is not null then
      update public.recipes r set
        source_url = coalesce(p_recipe ->> 'source_url', r.source_url),
        source_url_normalized = coalesce(p_recipe ->> 'source_url_normalized', r.source_url_normalized),
        source_domain = coalesce(p_recipe ->> 'source_domain', r.source_domain),
        image_source_url = coalesce(p_recipe ->> 'image_source_url', r.image_source_url),
        import_snapshot = coalesce(p_recipe -> 'import_snapshot', r.import_snapshot),
        imported_at = coalesce((p_recipe ->> 'imported_at')::timestamptz, r.imported_at)
      where r.id = v_recipe_id;
    else
      -- "Recently updated" sorts on the container.
      update public.recipes r set updated_at = now() where r.id = v_recipe_id;
    end if;
  end if;

  delete from public.recipe_ingredients i where i.version_id = v_version.id;
  insert into public.recipe_ingredients (
    version_id, position, section, raw_text, quantity, quantity_max, unit, name, prep_note, is_optional
  )
  select v_version.id, coalesce(x.position, x.ord::integer - 1), x.section, x.raw_text, x.quantity,
    x.quantity_max, x.unit, x.name, x.prep_note, coalesce(x.is_optional, false)
  from rows from (
    jsonb_to_recordset(p_ingredients) as (
      position integer, section text, raw_text text, quantity numeric, quantity_max numeric,
      unit text, name text, prep_note text, is_optional boolean
    )
  ) with ordinality as x (
    position, section, raw_text, quantity, quantity_max, unit, name, prep_note, is_optional, ord
  );

  -- Tags belong to the container (spec 4.2). The caller decides them; this
  -- only writes them in the same transaction. null leaves existing tags alone.
  if p_tags is not null then
    if jsonb_typeof(p_tags) <> 'array' then
      raise exception 'p_tags must be a json array' using errcode = '22023';
    end if;
    delete from public.recipe_tags t where t.recipe_id = v_recipe_id;
    insert into public.recipe_tags (recipe_id, tag_id, source, is_suppressed)
    select v_recipe_id, x.tag_id, x.source, coalesce(x.is_suppressed, false)
    from jsonb_to_recordset(p_tags) as x (tag_id uuid, source text, is_suppressed boolean);
  end if;

  return query select v_recipe_id, v_version.id, v_version.updated_at;
end;
$$;

revoke execute on function public.save_recipe_version(text, jsonb, jsonb, uuid, uuid, jsonb, timestamptz, jsonb) from public, anon;
grant execute on function public.save_recipe_version(text, jsonb, jsonb, uuid, uuid, jsonb, timestamptz, jsonb) to authenticated, service_role;
