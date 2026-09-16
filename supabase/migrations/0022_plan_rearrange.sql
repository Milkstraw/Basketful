-- P3-10: the "Rearrange week" sheet (spec 4.5). Two things the sheet needs
-- that the plan screen did not:
--   * a card dropped on a night that is off turns that night on, rather than
--     being refused, so every slot in the sheet takes a card (p_turn_day_on);
--   * a card dropped on a day that already has its meal trades places with
--     it, because a day holds one meal (swap_plan_recipes).
-- move_plan_recipe is dropped and recreated rather than overloaded: two
-- signatures would leave PostgREST guessing which one a call meant.

drop function if exists public.move_plan_recipe(uuid, smallint, integer);

create or replace function public.move_plan_recipe(
  p_plan_recipe_id uuid,
  p_day smallint,
  p_index integer,
  p_turn_day_on boolean default false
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

  -- A day with no meal takes a card only when the caller means to turn the
  -- night on with the drop; the note goes with the night off.
  if p_day is not null
     and not coalesce((select d.has_meal from public.plan_days d
                       where d.plan_id = v_plan_id and d.day = p_day), true) then
    if not p_turn_day_on then
      raise exception 'day % has no meal', p_day using errcode = '22023';
    end if;
    update public.plan_days
    set has_meal = true, note = null
    where plan_id = v_plan_id and day = p_day;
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

-- Two cards trade places: each takes the other's day and position, so a card
-- swapped out of a day lands exactly where the other one was, Unscheduled
-- included. Positions are not unique per day, so the two updates need no
-- parking spot in between.
create or replace function public.swap_plan_recipes(p_a uuid, p_b uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_a public.plan_recipes;
  v_b public.plan_recipes;
begin
  if p_a = p_b then
    return;
  end if;
  select * into v_a from public.plan_recipes where id = p_a;
  select * into v_b from public.plan_recipes where id = p_b;
  if v_a.id is null or v_b.id is null then
    raise exception 'plan recipe not found' using errcode = 'P0002';
  end if;
  if v_a.plan_id <> v_b.plan_id then
    raise exception 'cards belong to different plans' using errcode = '22023';
  end if;
  perform 1 from public.plan_recipes where plan_id = v_a.plan_id for update;

  update public.plan_recipes set day = v_b.day, position = v_b.position where id = p_a;
  update public.plan_recipes set day = v_a.day, position = v_a.position where id = p_b;
end;
$$;

revoke execute on function public.move_plan_recipe(uuid, smallint, integer, boolean) from public, anon;
revoke execute on function public.swap_plan_recipes(uuid, uuid) from public, anon;
grant execute on function public.move_plan_recipe(uuid, smallint, integer, boolean) to authenticated;
grant execute on function public.swap_plan_recipes(uuid, uuid) to authenticated;
