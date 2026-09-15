-- P3-02: store management for the Settings screen (spec 4.8, 7 "Settings").
-- Adding a store, renaming it, and editing one store's aisle_order are
-- single-row writes and stay client-side. These three touch more than one
-- row, so per CLAUDE.md they run as RPCs.

-- Reorder (spec 7 "reorder"): swap a store's position with its neighbor.
-- Buttons are enough UI (P3-02 scope note), so this takes a direction rather
-- than a whole reordered array.
create or replace function public.move_store(p_store_id uuid, p_direction text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_position integer;
  v_neighbor_id uuid;
  v_neighbor_position integer;
begin
  if p_direction not in ('up', 'down') then
    raise exception 'invalid direction %', p_direction using errcode = '22023';
  end if;

  select household_id, position into v_household_id, v_position
  from public.stores where id = p_store_id;
  if v_household_id is null then
    raise exception 'store % not found', p_store_id using errcode = 'P0002';
  end if;

  if p_direction = 'up' then
    select id, position into v_neighbor_id, v_neighbor_position
    from public.stores
    where household_id = v_household_id and position < v_position
    order by position desc limit 1;
  else
    select id, position into v_neighbor_id, v_neighbor_position
    from public.stores
    where household_id = v_household_id and position > v_position
    order by position asc limit 1;
  end if;

  if v_neighbor_id is null then
    return; -- already first/last: nothing to do
  end if;

  update public.stores set position = v_neighbor_position where id = p_store_id;
  update public.stores set position = v_position where id = v_neighbor_id;
end;
$$;

revoke execute on function public.move_store(uuid, text) from public, anon;
grant execute on function public.move_store(uuid, text) to authenticated;

-- Exactly one default store per household (spec 3, unique index on stores).
-- Clear, then set: that index is not deferrable and is checked row by row, so
-- one UPDATE flipping both rows could collide depending on scan order.
create or replace function public.set_default_store(p_store_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
begin
  select household_id into v_household_id from public.stores where id = p_store_id;
  if v_household_id is null then
    raise exception 'store % not found', p_store_id using errcode = 'P0002';
  end if;

  update public.stores set is_default = false
  where household_id = v_household_id and is_default and id <> p_store_id;
  update public.stores set is_default = true where id = p_store_id and not is_default;
end;
$$;

revoke execute on function public.set_default_store(uuid) from public, anon;
grant execute on function public.set_default_store(uuid) to authenticated;

-- Delete a store, moving its list rows to the default (or the next store
-- when the default goes), reassigning the default, and closing the position
-- gap. A household always keeps at least one store: ingredient
-- catalog rows and generated list items fall back to the default store, so
-- losing the last one would leave nothing to fall back to.
create or replace function public.delete_store(p_store_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_was_default boolean;
  v_target_id uuid;
begin
  select household_id, is_default into v_household_id, v_was_default
  from public.stores where id = p_store_id;
  if v_household_id is null then
    raise exception 'store % not found', p_store_id using errcode = 'P0002';
  end if;

  -- The store that takes over: the default, or the first other store when
  -- the default itself is being deleted.
  select id into v_target_id
  from public.stores
  where household_id = v_household_id and id <> p_store_id
  order by (not v_was_default and is_default) desc, position
  limit 1;
  if v_target_id is null then
    raise exception 'cannot delete the only store' using errcode = '23514';
  end if;

  -- List rows would otherwise get a null store (on delete set null) and show
  -- under no tab, checked and hand-added rows included.
  update public.plan_items i set store_id = v_target_id
  from public.plans p
  where p.id = i.plan_id and p.household_id = v_household_id and i.store_id = p_store_id;

  delete from public.stores where id = p_store_id;

  if v_was_default then
    update public.stores set is_default = true where id = v_target_id;
  end if;

  update public.stores s
  set position = n.pos
  from (
    select id, row_number() over (order by position) - 1 as pos
    from public.stores where household_id = v_household_id
  ) n
  where s.id = n.id;
end;
$$;

revoke execute on function public.delete_store(uuid) from public, anon;
grant execute on function public.delete_store(uuid) to authenticated;
