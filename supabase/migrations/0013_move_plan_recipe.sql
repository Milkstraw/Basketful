-- P2-02: move a recipe card within a day, between days, or to and from
-- Unscheduled (spec 4.5 "Reordering"). Positions are renumbered 0..n in the
-- source and target lists in one call; features/plans/move.ts mirrors this
-- for the optimistic update.

create or replace function public.move_plan_recipe(
  p_plan_recipe_id uuid,
  p_day smallint,
  p_index integer
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_plan_id uuid;
  v_from smallint;
begin
  select pr.plan_id, pr.day into v_plan_id, v_from
  from public.plan_recipes pr where pr.id = p_plan_recipe_id;
  if v_plan_id is null then
    raise exception 'plan recipe % not found', p_plan_recipe_id using errcode = 'P0002';
  end if;
  -- Two people dragging at once: serialize on the plan's cards.
  perform 1 from public.plan_recipes where plan_id = v_plan_id for update;

  if p_day is not null and not (select d.has_meal from public.plan_days d
                                where d.plan_id = v_plan_id and d.day = p_day) then
    raise exception 'day % has no meal', p_day using errcode = '22023';
  end if;

  -- The target list without the moved card ranks 0..n-1; the moved card
  -- slots in just before the clamped index, then everything is renumbered.
  with others as (
    select id, (row_number() over (order by position, created_at) - 1)::numeric as k
    from public.plan_recipes
    where plan_id = v_plan_id and day is not distinct from p_day and id <> p_plan_recipe_id
  ),
  ranked as (
    select id, k from others
    union all
    select p_plan_recipe_id,
           least(greatest(p_index, 0), (select count(*) from others)) - 0.5
  ),
  numbered as (
    select id, row_number() over (order by k) - 1 as pos from ranked
  )
  update public.plan_recipes pr
  set day = p_day, position = n.pos
  from numbered n
  where pr.id = n.id;

  if v_from is distinct from p_day then
    update public.plan_recipes pr
    set position = n.pos
    from (
      select id, row_number() over (order by position, created_at) - 1 as pos
      from public.plan_recipes
      where plan_id = v_plan_id and day is not distinct from v_from
    ) n
    where pr.id = n.id;
  end if;
end;
$$;

revoke execute on function public.move_plan_recipe(uuid, smallint, integer) from public, anon;
grant execute on function public.move_plan_recipe(uuid, smallint, integer) to authenticated;
