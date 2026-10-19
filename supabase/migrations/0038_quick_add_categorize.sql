-- #73: quick-add files an item by the catalog, merges a name already on the
-- list, and the "Pick aisle" chip teaches the catalog under the list's key.
-- Spec: docs/specs/73-quick-add-categorize.md.
--
-- Both functions keep their old call shapes: the new arguments have defaults.
-- The old signatures are dropped first, because create or replace with a
-- longer argument list makes an overload and a four-argument call would then
-- be ambiguous.

drop function public.quick_add_item(uuid, date, uuid, text);

-- 0037's function, plus:
-- - p_category: the aisle the phone found in the catalog; blank means Other.
-- - p_merge_item_id: a row already on this store's list for the week under the
--   same name. It is un-ticked and un-skipped instead of a second row being
--   added. An id that is not on this household's plan for the week, under this
--   store, is ignored, so it can never touch another list or tab.
create function public.quick_add_item(
  p_household_id uuid,
  p_week_start date,
  p_store_id uuid,
  p_name text,
  p_category text default 'Other',
  p_merge_item_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan_id uuid;
begin
  if p_name is null or btrim(p_name) = '' then
    raise exception 'an item needs a name' using errcode = '22023';
  end if;

  v_plan_id := public.ensure_plan(p_household_id, p_week_start);

  -- Under RLS another household's stores read as missing, so this also stops
  -- an item being attached to a store that is not ours.
  if p_store_id is not null and not exists (
    select 1 from public.stores s
    where s.id = p_store_id and s.household_id = p_household_id
  ) then
    raise exception 'store not found' using errcode = '22023';
  end if;

  if p_merge_item_id is not null then
    update public.plan_items
    set is_checked = false, is_skipped = false
    where id = p_merge_item_id and plan_id = v_plan_id
      and store_id is not distinct from p_store_id;
    if found then
      return v_plan_id;
    end if;
  end if;

  insert into public.plan_items (plan_id, store_id, name, is_manual, category, added_by)
  values (
    v_plan_id, p_store_id, btrim(p_name), true,
    coalesce(nullif(btrim(p_category), ''), 'Other'), (select auth.uid())
  );

  return v_plan_id;
end;
$$;
revoke execute on function public.quick_add_item(uuid, date, uuid, text, text, uuid) from public, anon;
grant execute on function public.quick_add_item(uuid, date, uuid, text, text, uuid) to authenticated;

drop function public.set_item_placement(uuid, text, uuid);

-- 0035's function, plus p_catalog_name: the key the list files the item under
-- ("tomato" for a row reading "Tomatoes"). Null keeps the old behaviour, the
-- item's name as shown.
create function public.set_item_placement(
  p_item_id uuid,
  p_category text,
  p_store_id uuid,
  p_catalog_name text default null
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

  v_name := coalesce(nullif(btrim(p_catalog_name), ''), v_name);

  insert into public.ingredient_catalog (household_id, canonical_name, category, store_id, is_liquid)
  values (v_household_id, v_name, p_category, p_store_id, public.is_common_liquid(v_name))
  on conflict (household_id, canonical_name)
  do update set category = excluded.category, store_id = excluded.store_id;
end;
$$;
revoke execute on function public.set_item_placement(uuid, text, uuid, text) from public, anon;
grant execute on function public.set_item_placement(uuid, text, uuid, text) to authenticated;

select public.record_schema_version(38);
