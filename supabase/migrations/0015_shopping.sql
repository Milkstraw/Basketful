-- P2-07: the shopping screen's long-press sheet (spec 4.8) changes an item's
-- category and store and writes the change back to the catalog so future
-- lists get it right without asking. Two tables in one transaction, so it is
-- an RPC rather than a client-side sequence of writes.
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

  insert into public.ingredient_catalog (household_id, canonical_name, category, store_id)
  values (v_household_id, v_name, p_category, p_store_id)
  on conflict (household_id, canonical_name)
  do update set category = excluded.category, store_id = excluded.store_id;
end;
$$;

revoke execute on function public.set_item_placement(uuid, text, uuid) from public, anon;
grant execute on function public.set_item_placement(uuid, text, uuid) to authenticated;
