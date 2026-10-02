-- Changing the week start day used to strand every plan the household had.
--
-- A plan is keyed by plans.week_start and each recipe sits at an offset of
-- 0-6 from it (0003). Change user_settings.week_start_dow and every screen
-- computes a different week_start, so the lookup finds nothing and the week
-- reads as empty while the plan is still there on the old grid.
--
-- The plan slides intact onto the new grid: same days, same order, same
-- notes, moved back to the new-grid week that contains its old start. Recipes
-- therefore move 1-6 days earlier. Keeping each recipe on its calendar date
-- instead would split one old week across two new ones; that was considered
-- and not chosen. Spec: docs/specs/FIX-week-start-dow-shifts-plans.md.
--
-- The setting is per user and plans are per household: whoever changes theirs
-- last moves the shared plans. That is the existing model, flagged in the spec.
create or replace function public.set_week_start_dow(p_dow smallint)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_household uuid;
  v_moved integer := 0;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_dow is null or p_dow < 0 or p_dow > 6 then
    raise exception 'week start day must be 0 to 6' using errcode = '22023';
  end if;

  insert into public.user_settings (user_id, week_start_dow)
  values (v_uid, p_dow)
  on conflict (user_id) do update
    set week_start_dow = excluded.week_start_dow, updated_at = now();

  -- Same limit(1) the app uses to pick a household (AuthProvider.useHousehold).
  select m.household_id into v_household
  from public.household_members m where m.user_id = v_uid limit 1;
  if v_household is null then
    return 0;
  end if;

  -- Backwards by 0-6 days. A plan already on the new grid shifts by zero and
  -- is skipped by the <> 0. Backwards can never land on another plan's current
  -- week_start - those are seven days apart on one day of week - so no
  -- deferred constraint and no two-pass update. The not-exists guard is for
  -- plans left on a third grid by an earlier change: those are left alone
  -- rather than colliding.
  with shifted as (
    update public.plans p
    set week_start = p.week_start - ((extract(dow from p.week_start)::integer - p_dow + 7) % 7)
    where p.household_id = v_household
      and ((extract(dow from p.week_start)::integer - p_dow + 7) % 7) <> 0
      and not exists (
        select 1 from public.plans q
        where q.household_id = p.household_id
          and q.week_start =
            p.week_start - ((extract(dow from p.week_start)::integer - p_dow + 7) % 7)
      )
    returning 1
  )
  select count(*) into v_moved from shifted;

  return v_moved;
end;
$$;
revoke execute on function public.set_week_start_dow(smallint) from public, anon;
grant execute on function public.set_week_start_dow(smallint) to authenticated;
