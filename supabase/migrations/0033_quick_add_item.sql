-- #79: quick-add on a week that has no plan yet.
--
-- A week's list hangs off its row in plans, and that row only exists once
-- something on the Plan tab has asked for it (ensure_plan, 0012). The Shop
-- tab's quick-add inserted straight into plan_items with no plan to point at,
-- so it failed on every week nobody had touched. This creates the plan if it
-- is missing and adds the item in one transaction: two tables, so an RPC.
-- Spec: docs/specs/79-quick-add-empty-week.md.
--
-- Runs under the caller's RLS like the other plan RPCs. A non-member fails
-- ensure_plan's insert policy (42501), even when the plan already exists, since
-- the policy is checked before on conflict. Returns the plan's id so the Shop
-- tab can pick it up.
create or replace function public.quick_add_item(
  p_household_id uuid,
  p_week_start date,
  p_store_id uuid,
  p_name text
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

  insert into public.plan_items (plan_id, store_id, name, is_manual, category)
  values (v_plan_id, p_store_id, btrim(p_name), true, 'Other');

  return v_plan_id;
end;
$$;
revoke execute on function public.quick_add_item(uuid, date, uuid, text) from public, anon;
grant execute on function public.quick_add_item(uuid, date, uuid, text) to authenticated;

select public.record_schema_version(33);
