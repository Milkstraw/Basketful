-- P2-10: "Finish shopping" (spec 4.5, 4.8). Marks the plan done, bumps
-- cooked stats on every recipe in it, and optionally rolls unchecked,
-- unskipped items into next week's plan (created on demand) as manual items
-- keeping their store. Three tables, so one RPC.
--
-- Idempotent: the status flip is the guard. A second call on a done plan
-- changes nothing, so cooked_count goes up exactly once per plan and items
-- are never rolled over twice. Returns next week's plan id when items were
-- rolled over, otherwise null.
create or replace function public.finish_plan(p_plan_id uuid, p_roll_over boolean)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_week_start date;
  v_next_id uuid;
begin
  update public.plans p
  set status = 'done'
  where p.id = p_plan_id and p.status <> 'done'
  returning p.household_id, p.week_start into v_household_id, v_week_start;

  if v_household_id is null then
    if not exists (select 1 from public.plans p where p.id = p_plan_id) then
      raise exception 'plan % not found', p_plan_id using errcode = 'P0002';
    end if;
    return null; -- already done
  end if;

  -- Once per recipe, even when it is on the plan twice.
  update public.recipes r
  set cooked_count = r.cooked_count + 1, last_cooked_at = now()
  where r.id in (select pr.recipe_id from public.plan_recipes pr where pr.plan_id = p_plan_id);

  if not p_roll_over
     or not exists (select 1 from public.plan_items it
                    where it.plan_id = p_plan_id and not it.is_checked and not it.is_skipped) then
    return null;
  end if;

  insert into public.plans (household_id, week_start)
  values (v_household_id, v_week_start + 7)
  on conflict (household_id, week_start) do nothing;
  select p.id into v_next_id from public.plans p
  where p.household_id = v_household_id and p.week_start = v_week_start + 7;

  -- ponytail: an item already on next week's list at the same store is skipped
  -- rather than merged; quantities there are free text once manual.
  insert into public.plan_items (plan_id, store_id, name, quantity_display, category, is_manual, position)
  select v_next_id, it.store_id, it.name, it.quantity_display, it.category, true,
         coalesce((select max(n.position) from public.plan_items n
                   where n.plan_id = v_next_id and n.is_manual), -1)
         + row_number() over (order by it.position, it.name)
  from public.plan_items it
  where it.plan_id = p_plan_id and not it.is_checked and not it.is_skipped
    and not exists (select 1 from public.plan_items n
                    where n.plan_id = v_next_id and n.name = it.name
                      and n.store_id is not distinct from it.store_id);

  return v_next_id;
end;
$$;

revoke execute on function public.finish_plan(uuid, boolean) from public, anon;
grant execute on function public.finish_plan(uuid, boolean) to authenticated;
