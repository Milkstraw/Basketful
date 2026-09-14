-- P1-12: "Add to this week" from the recipe detail (spec 4.3, 4.5). Creates
-- the week's plan on demand (its seven plan_days come from the insert
-- trigger) and appends the recipe to Unscheduled. Two tables, so one RPC.
-- The household is the recipe's, read under the caller's RLS: a recipe the
-- caller cannot see is "not found". The day picker and servings sheet are
-- P2-03; this is the one-tap path.

create or replace function public.add_recipe_to_week(
  p_recipe_id uuid,
  p_version_id uuid,
  p_week_start date,
  p_servings_multiplier numeric
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_plan_id uuid;
  v_id uuid;
begin
  select r.household_id into v_household_id from public.recipes r where r.id = p_recipe_id;
  if v_household_id is null then
    raise exception 'recipe % not found', p_recipe_id using errcode = 'P0002';
  end if;

  insert into public.plans (household_id, week_start)
  values (v_household_id, p_week_start)
  on conflict (household_id, week_start) do nothing;
  select p.id into v_plan_id from public.plans p
  where p.household_id = v_household_id and p.week_start = p_week_start;

  insert into public.plan_recipes (plan_id, recipe_id, version_id, servings_multiplier, day, position)
  values (
    v_plan_id, p_recipe_id, p_version_id, p_servings_multiplier, null,
    coalesce((select max(pr.position) + 1 from public.plan_recipes pr
              where pr.plan_id = v_plan_id and pr.day is null), 0)
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.add_recipe_to_week(uuid, uuid, date, numeric) from public, anon;
grant execute on function public.add_recipe_to_week(uuid, uuid, date, numeric) to authenticated;
