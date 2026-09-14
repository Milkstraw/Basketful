-- P2-06: write a generated grocery list into plan_items (spec 4.7
-- "Regeneration"). lib/ingredients/merge.ts computes the rows; this applies
-- them in one transaction without losing check state or manual items:
--   1. each new row takes the recipe-sourced row with the same name and store,
--   2. then the same name at another store (its catalog store changed: the
--      row moves and keeps its checks),
--   3. otherwise it is inserted;
--   recipe-sourced rows left unmatched are deleted, manual rows never touched.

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
