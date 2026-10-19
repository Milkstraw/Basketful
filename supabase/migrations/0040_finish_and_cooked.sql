-- #133: "Finish shopping" stops counting meals as cooked; "Everything's
-- cooked" on the plan does that instead, and carries uncooked meals into next
-- week. Spec: docs/specs/133-cooked-and-finish.md.

-- When the week's cooking was closed out; null until then.
alter table public.plans add column cooked_at timestamptz;
-- Weeks finished before #133 already had their cooks counted by finish_plan:
-- mark them cooked so "Everything's cooked" does not count them again.
update public.plans set cooked_at = updated_at where status = 'done';
-- A card carried over whose ingredients were already bought: the list
-- generator (planLines) leaves its ingredients out.
alter table public.plan_recipes add column ingredients_bought boolean not null default false;

-- 0016's finish_plan without the cooked stats: done status and the optional
-- roll-over of unbought items only.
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

  if not p_roll_over
     or not exists (select 1 from public.plan_items it
                    where it.plan_id = p_plan_id and not it.is_checked and not it.is_skipped) then
    return null;
  end if;

  v_next_id := public.ensure_plan(v_household_id, v_week_start + 7);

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

-- "Everything's cooked". p_moves is [{plan_recipe_id, add_ingredients}]: each
-- card moves to the end of next week's Unscheduled (created on demand) with
-- its recipe, version and servings; add_ingredients false marks it bought.
-- Recipes still on the week afterwards count as cooked, once each.
--
-- Idempotent: cooked_at is the guard, so a second call moves and counts
-- nothing. Returns next week's plan id when anything moved, otherwise null.
create or replace function public.finish_cooking(p_plan_id uuid, p_moves jsonb)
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
  set cooked_at = now()
  where p.id = p_plan_id and p.cooked_at is null
  returning p.household_id, p.week_start into v_household_id, v_week_start;

  if v_household_id is null then
    if not exists (select 1 from public.plans p where p.id = p_plan_id) then
      raise exception 'plan % not found', p_plan_id using errcode = 'P0002';
    end if;
    return null; -- already cooked
  end if;

  perform 1 from public.plan_recipes where plan_id = p_plan_id for update;

  if exists (
    select 1 from jsonb_array_elements(coalesce(p_moves, '[]')) m
    where not exists (select 1 from public.plan_recipes pr
                      where pr.id = (m ->> 'plan_recipe_id')::uuid and pr.plan_id = p_plan_id)
  ) then
    raise exception 'a card to move is not on plan %', p_plan_id using errcode = 'P0002';
  end if;

  if jsonb_array_length(coalesce(p_moves, '[]')) > 0 then
    v_next_id := public.ensure_plan(v_household_id, v_week_start + 7);

    insert into public.plan_recipes (plan_id, recipe_id, version_id, servings_multiplier,
                                     day, position, ingredients_bought)
    select v_next_id, pr.recipe_id, pr.version_id, pr.servings_multiplier, null,
           coalesce((select max(n.position) from public.plan_recipes n
                     where n.plan_id = v_next_id and n.day is null), -1)
           + row_number() over (order by pr.day nulls last, pr.position),
           not m.add_ingredients
    from (select distinct on ((x ->> 'plan_recipe_id')::uuid)
            (x ->> 'plan_recipe_id')::uuid as id,
            coalesce((x ->> 'add_ingredients')::boolean, false) as add_ingredients
          from jsonb_array_elements(p_moves) x
          -- A card listed twice: "add again" wins, so food is never wrongly left off.
          order by (x ->> 'plan_recipe_id')::uuid, coalesce((x ->> 'add_ingredients')::boolean, false) desc) m
    join public.plan_recipes pr on pr.id = m.id;

    delete from public.plan_recipes pr
    where pr.id in (select (m ->> 'plan_recipe_id')::uuid from jsonb_array_elements(p_moves) m);
  end if;

  -- After the moves: a recipe only counts if a card for it stayed.
  update public.recipes r
  set cooked_count = r.cooked_count + 1, last_cooked_at = now()
  where r.id in (select pr.recipe_id from public.plan_recipes pr where pr.plan_id = p_plan_id);

  return v_next_id;
end;
$$;

revoke execute on function public.finish_cooking(uuid, jsonb) from public, anon;
grant execute on function public.finish_cooking(uuid, jsonb) to authenticated;

select public.record_schema_version(40);
