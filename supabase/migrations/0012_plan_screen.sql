-- P2-01, P2-03, P2-04: the plan screen's multi-table writes (spec 4.5).
-- Every function creates the week's plan on demand (its seven plan_days come
-- from the insert trigger) and runs under the caller's RLS. plan_days.day is
-- the offset from week_start, so day 0 is the plan's first day.

-- The week's plan for a household, created if missing. Under RLS a household
-- the caller is not in fails the insert's policy check.
create or replace function public.ensure_plan(p_household_id uuid, p_week_start date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan_id uuid;
begin
  insert into public.plans (household_id, week_start)
  values (p_household_id, p_week_start)
  on conflict (household_id, week_start) do nothing;
  select p.id into v_plan_id from public.plans p
  where p.household_id = p_household_id and p.week_start = p_week_start;
  return v_plan_id;
end;
$$;

-- P2-03: add to a day or (p_day null) to Unscheduled, appended at the end.
-- Replaces the P1-12 one-tap version, which always used Unscheduled.
drop function public.add_recipe_to_week(uuid, uuid, date, numeric);
create function public.add_recipe_to_week(
  p_recipe_id uuid,
  p_version_id uuid,
  p_week_start date,
  p_servings_multiplier numeric,
  p_day smallint default null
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
  v_plan_id := public.ensure_plan(v_household_id, p_week_start);

  -- 4.5: recipes cannot be dropped on an off day.
  if p_day is not null and not (select d.has_meal from public.plan_days d
                                where d.plan_id = v_plan_id and d.day = p_day) then
    raise exception 'day % has no meal', p_day using errcode = '22023';
  end if;

  insert into public.plan_recipes (plan_id, recipe_id, version_id, servings_multiplier, day, position)
  values (
    v_plan_id, p_recipe_id, p_version_id, p_servings_multiplier, p_day,
    coalesce((select max(pr.position) + 1 from public.plan_recipes pr
              where pr.plan_id = v_plan_id and pr.day is not distinct from p_day), 0)
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- P2-01: turn a day's meal on or off, with its note. Turning a day off moves
-- its recipes to the end of Unscheduled, keeping their order.
create or replace function public.set_plan_day(
  p_household_id uuid,
  p_week_start date,
  p_day smallint,
  p_has_meal boolean,
  p_note text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan_id uuid;
  v_base integer;
begin
  v_plan_id := public.ensure_plan(p_household_id, p_week_start);
  update public.plan_days
  set has_meal = p_has_meal, note = nullif(btrim(p_note), '')
  where plan_id = v_plan_id and day = p_day;

  if not p_has_meal then
    select coalesce(max(pr.position) + 1, 0) into v_base
    from public.plan_recipes pr where pr.plan_id = v_plan_id and pr.day is null;
    update public.plan_recipes pr
    set day = null, position = v_base + moved.rn
    from (
      select id, row_number() over (order by position, created_at) - 1 as rn
      from public.plan_recipes
      where plan_id = v_plan_id and day = p_day
    ) moved
    where pr.id = moved.id;
  end if;
  return v_plan_id;
end;
$$;

-- P2-04: "Copy last week" copies plan_days, plan_recipes (day and position),
-- and manual plan_items from the week before into an empty week.
create or replace function public.copy_last_week(p_household_id uuid, p_week_start date)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source_id uuid;
  v_plan_id uuid;
begin
  select p.id into v_source_id from public.plans p
  where p.household_id = p_household_id and p.week_start = p_week_start - 7;
  if v_source_id is null then
    raise exception 'no plan for the week of %', p_week_start - 7 using errcode = 'P0002';
  end if;

  v_plan_id := public.ensure_plan(p_household_id, p_week_start);
  if exists (select 1 from public.plan_recipes where plan_id = v_plan_id)
     or exists (select 1 from public.plan_items where plan_id = v_plan_id) then
    raise exception 'the week of % is not empty', p_week_start using errcode = 'BF409';
  end if;

  update public.plan_days d
  set has_meal = s.has_meal, note = s.note
  from public.plan_days s
  where s.plan_id = v_source_id and d.plan_id = v_plan_id and d.day = s.day;

  insert into public.plan_recipes (plan_id, recipe_id, version_id, servings_multiplier, day, position)
  select v_plan_id, recipe_id, version_id, servings_multiplier, day, position
  from public.plan_recipes where plan_id = v_source_id;

  insert into public.plan_items (plan_id, store_id, name, quantity, quantity_display, unit,
                                 purchase_display, category, is_manual, is_staple, is_optional,
                                 sources, position)
  select v_plan_id, store_id, name, quantity, quantity_display, unit,
         purchase_display, category, true, is_staple, is_optional, sources, position
  from public.plan_items where plan_id = v_source_id and is_manual;
  return v_plan_id;
end;
$$;

revoke execute on function public.ensure_plan(uuid, date) from public, anon;
revoke execute on function public.add_recipe_to_week(uuid, uuid, date, numeric, smallint) from public, anon;
revoke execute on function public.set_plan_day(uuid, date, smallint, boolean, text) from public, anon;
revoke execute on function public.copy_last_week(uuid, date) from public, anon;
grant execute on function public.ensure_plan(uuid, date) to authenticated;
grant execute on function public.add_recipe_to_week(uuid, uuid, date, numeric, smallint) to authenticated;
grant execute on function public.set_plan_day(uuid, date, smallint, boolean, text) to authenticated;
grant execute on function public.copy_last_week(uuid, date) to authenticated;
