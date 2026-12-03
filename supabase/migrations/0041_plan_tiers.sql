-- #146: free and premium plans (docs/specs/146-plan-tiers.md).
--
-- Every limit is a trigger on the table it limits, so every write path is
-- held to it: the RPCs, direct inserts under RLS, a settings restore, and the
-- admin RPCs. The numbers live once, in plan_limits(); the app reads them
-- through household_plan() and never keeps its own copy.

-- 'premium' as the column default keeps existing households, test fixtures,
-- and the demo seed as they were. The two RPCs that make a household for a
-- person set 'free' explicitly (below).
alter table public.households
  add column plan text not null default 'premium' check (plan in ('free', 'premium'));

create or replace function public.plan_limits()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '{"recipes": 20, "imports": 5, "stores": 2, "members": 2}'::jsonb;
$$;
grant execute on function public.plan_limits() to authenticated, service_role;

-- The plan changes only outside the client roles: admin_set_plan now, the
-- Stripe webhook (service role) later. Invoker, so current_user is the caller.
create or replace function public.guard_household_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.plan is distinct from old.plan and current_user in ('authenticated', 'anon') then
    raise exception 'the plan is not changed here' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger households_guard_plan before update on public.households
  for each row execute function public.guard_household_plan();

-- Admins read every household's plan for the portal's picker.
create policy households_select_admin on public.households for select to authenticated
  using (public.is_platform_admin());

create or replace function public.admin_set_plan(p_household_id uuid, p_plan text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  if p_plan not in ('free', 'premium') then
    raise exception 'plan must be free or premium' using errcode = '22023';
  end if;
  select plan into v_old from public.households where id = p_household_id for update;
  if not found then
    raise exception 'household not found' using errcode = 'P0002';
  end if;
  update public.households set plan = p_plan where id = p_household_id;
  perform public.admin_log('set_plan', p_household_id, null,
    jsonb_build_object('from', v_old, 'to', p_plan));
end;
$$;
revoke execute on function public.admin_set_plan(uuid, text) from public, anon;
grant execute on function public.admin_set_plan(uuid, text) to authenticated;

-- Successful imports, per household per calendar month (UTC). A counter, not a
-- count of recipes, so deleting an imported recipe does not give the import
-- back. Members read it; only count_household_import writes it.
create table public.household_imports (
  household_id uuid not null references public.households (id) on delete cascade,
  month date not null,
  count integer not null default 0 check (count >= 0),
  primary key (household_id, month)
);
alter table public.household_imports enable row level security;
create policy household_imports_select on public.household_imports for select to authenticated
  using (public.is_household_member(household_id));

-- Callable by any member, which only lets them use up their own allowance.
create or replace function public.count_household_import(p_household_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_household_member(p_household_id) then
    raise exception 'not permitted' using errcode = '42501';
  end if;
  insert into public.household_imports (household_id, month, count)
  values (p_household_id, date_trunc('month', now())::date, 1)
  on conflict (household_id, month) do update set count = public.household_imports.count + 1;
end;
$$;
revoke execute on function public.count_household_import(uuid) from public, anon;
grant execute on function public.count_household_import(uuid) to authenticated;

-- One lock per household for every limit check, so two writes at 19 recipes
-- (or one store each) queue rather than both counting 19.
create or replace function public.lock_household_plan(p_household_id uuid)
returns text
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('plan:' || p_household_id::text, 0));
  select plan from public.households where id = p_household_id;
$$;

-- Recipes added from the curated set are marked by the trigger from this
-- transaction-local flag, never from what the client sends.
alter table public.recipes add column is_curated boolean not null default false;

-- Invoker on purpose: current_user tells a client save ('authenticated', where
-- an imported_at means a successful import) from a settings restore or an
-- admin copy (security definer, where it is the restored or copied value).
create or replace function public.enforce_recipe_limits()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_limits jsonb := public.plan_limits();
  v_plan text;
  v_count integer;
  v_import boolean;
begin
  if new.household_id is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_curated := coalesce(current_setting('basketful.curated', true), '') = 'on';
  else
    new.is_curated := old.is_curated;
    if not (old.is_archived and not new.is_archived) then
      return new;
    end if;
  end if;

  -- ponytail: a hand-built client can save an import without imported_at and
  -- skip the count; it is still held to the recipe limit.
  v_import := tg_op = 'INSERT' and new.imported_at is not null and not new.is_curated
    and current_user = 'authenticated';
  v_plan := public.lock_household_plan(new.household_id);

  if v_plan = 'free' then
    if not new.is_curated and not new.is_archived then
      select count(*) into v_count from public.recipes r
      where r.household_id = new.household_id and not r.is_archived and not r.is_curated
        and r.id <> new.id;
      if v_count >= (v_limits ->> 'recipes')::integer then
        raise exception 'The free plan holds % recipes. Archive one to make room, or see Settings > Plan.',
          v_limits ->> 'recipes' using errcode = 'BF402';
      end if;
    end if;
    if v_import then
      select coalesce(max(i.count), 0) into v_count from public.household_imports i
      where i.household_id = new.household_id and i.month = date_trunc('month', now())::date;
      if v_count >= (v_limits ->> 'imports')::integer then
        raise exception 'The free plan includes % imports a month, and this month''s are used. See Settings > Plan.',
          v_limits ->> 'imports' using errcode = 'BF402';
      end if;
    end if;
  end if;

  if v_import then
    perform public.count_household_import(new.household_id);
  end if;
  return new;
end;
$$;
create trigger recipes_enforce_limits before insert or update on public.recipes
  for each row execute function public.enforce_recipe_limits();

-- Definer: stores and members are counted whole, whoever is writing.
create or replace function public.enforce_store_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := (public.plan_limits() ->> 'stores')::integer;
begin
  if public.lock_household_plan(new.household_id) = 'free'
     and (select count(*) from public.stores s where s.household_id = new.household_id) >= v_limit then
    raise exception 'The free plan has % stores. See Settings > Plan.', v_limit using errcode = 'BF402';
  end if;
  return new;
end;
$$;
create trigger stores_enforce_limit before insert on public.stores
  for each row execute function public.enforce_store_limit();

create or replace function public.enforce_member_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := (public.plan_limits() ->> 'members')::integer;
begin
  if public.lock_household_plan(new.household_id) = 'free'
     and (select count(*) from public.household_members m where m.household_id = new.household_id) >= v_limit then
    raise exception 'The free plan has % members per household.', v_limit using errcode = 'BF402';
  end if;
  return new;
end;
$$;
create trigger household_members_enforce_limit before insert on public.household_members
  for each row execute function public.enforce_member_limit();

-- What Settings > Plan shows, and what import-recipe checks. Invoker: a member
-- reads their own household through RLS and anyone else gets null; the
-- service role reads any household.
create or replace function public.household_plan(p_household_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'plan', h.plan,
    'limits', public.plan_limits(),
    'usage', jsonb_build_object(
      'recipes', (select count(*) from public.recipes r
                  where r.household_id = h.id and not r.is_archived and not r.is_curated),
      'imports', coalesce((select i.count from public.household_imports i
                           where i.household_id = h.id and i.month = date_trunc('month', now())::date), 0),
      'stores', (select count(*) from public.stores s where s.household_id = h.id),
      'members', (select count(*) from public.household_members m where m.household_id = h.id)
    )
  )
  from public.households h
  where h.id = p_household_id;
$$;
revoke execute on function public.household_plan(uuid) from public, anon;
grant execute on function public.household_plan(uuid) to authenticated, service_role;

-- add_curated_recipe (0019) raises the flag around its one save.
create or replace function public.add_curated_recipe(p_recipe_id uuid, p_household_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_version public.recipe_versions%rowtype;
  v_recipe_id uuid;
begin
  select v.* into v_version
  from public.recipe_versions v
  join public.recipes r on r.id = v.recipe_id
  where r.id = p_recipe_id and r.household_id is null and v.kind = 'original';
  if not found then
    raise exception 'curated recipe % not found', p_recipe_id using errcode = 'P0002';
  end if;

  perform set_config('basketful.curated', 'on', true);
  -- save_recipe_version reads only the keys it knows from each object.
  select s.recipe_id into v_recipe_id
  from public.save_recipe_version(
    p_kind => 'original',
    p_version => to_jsonb(v_version),
    p_ingredients => coalesce(
      (select jsonb_agg(to_jsonb(i) order by i.position)
       from public.recipe_ingredients i where i.version_id = v_version.id),
      '[]'::jsonb),
    p_household_id => p_household_id,
    p_tags => coalesce(
      (select jsonb_agg(jsonb_build_object(
         'tag_id', t.tag_id, 'source', t.source, 'is_suppressed', t.is_suppressed))
       from public.recipe_tags t where t.recipe_id = p_recipe_id),
      '[]'::jsonb)
  ) s;
  perform set_config('basketful.curated', '', true);
  return v_recipe_id;
end;
$$;

-- create_household (0023) and admin_create_household_for (0025), unchanged
-- but for the plan: a household made for a person starts free.
create or replace function public.create_household(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_approved_at timestamptz;
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- for update: two concurrent calls from one account queue here, so the
  -- membership check below cannot let both through.
  select approved_at into v_approved_at
  from public.account_approvals where user_id = v_uid
  for update;
  if v_approved_at is null then
    raise exception 'account is not approved' using errcode = '42501';
  end if;

  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'already in a household' using errcode = 'BF409';
  end if;

  insert into public.households (name, plan)
  values (coalesce(nullif(btrim(p_name), ''), 'Home'), 'free')
  returning id into v_household_id;
  insert into public.household_members (household_id, user_id, role)
  values (v_household_id, v_uid, 'owner');
  perform public.seed_household(v_household_id);
  return v_household_id;
end;
$$;

create or replace function public.admin_create_household_for(p_user_id uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_approved_at timestamptz;
  v_household_id uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'not permitted' using errcode = '42501';
  end if;

  select a.approved_at into v_approved_at
  from public.account_approvals a where a.user_id = p_user_id
  for update;
  if not found then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  if v_approved_at is null then
    raise exception 'account is not approved' using errcode = '42501';
  end if;
  if exists (select 1 from public.household_members m where m.user_id = p_user_id) then
    raise exception 'already in a household' using errcode = 'BF409';
  end if;

  insert into public.households (name, plan)
  values (coalesce(nullif(btrim(p_name), ''), 'Home'), 'free')
  returning id into v_household_id;
  insert into public.household_members (household_id, user_id, role)
  values (v_household_id, p_user_id, 'owner');
  perform public.seed_household(v_household_id);

  perform public.admin_log('create_household', v_household_id, p_user_id, '{}'::jsonb);
  return v_household_id;
end;
$$;

select public.record_schema_version(41);
