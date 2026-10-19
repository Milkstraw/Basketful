-- Local stack only. `supabase db reset` runs this after the migrations;
-- `supabase db push` never does, so none of it reaches the hosted project.
--
-- Anonymous users (the dev-only "Sign in as local test user" button) join the
-- seeded household as members the moment they are created, so every screen
-- can be exercised locally without a Google account.
create or replace function public.dev_join_seed_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_anonymous then
    insert into public.household_members (household_id, user_id, role)
    values ('11111111-1111-1111-1111-111111111111', new.id, 'member')
    on conflict do nothing;
    -- #70: a member with no name gets the name step before any screen.
    insert into public.profiles (user_id, display_name)
    values (new.id, 'Local tester')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger dev_join_seed_household
  after insert on auth.users
  for each row execute function public.dev_join_seed_household();

-- ---------------------------------------------------------------------------
-- P8-02: the demo household "The Sample Kitchen" (PLAN.md 15). Screenshots for
-- the public home page are captured from it (P8-03). Local stack only, never a
-- migration: the hosted project holds no demo row.
--
-- Its own dev user, demo@localhost, is the household's only member. Do not
-- join anyone else: useHousehold() does limit(1).maybeSingle() with no order,
-- so a second membership resolves to either household.
--
-- Recipes are copies of six curated ones from 0020: sheet-pan lemon chicken,
-- black bean tacos, beef chili, teriyaki salmon bowls, chickpea coconut curry,
-- sausage and greens pasta. Every id is derived with md5(), so re-running the
-- block inserts nothing twice. week_start is a literal so the demo reads the
-- same in every environment.
-- ---------------------------------------------------------------------------
do $demo$
declare
  v_h constant uuid := md5('the-sample-kitchen')::uuid;
  v_user constant uuid := md5('the-sample-kitchen:user')::uuid;
  v_plan constant uuid := md5('the-sample-kitchen:plan')::uuid;
  v_store uuid;
  v_slugs constant text[] := array[
    'sheet-pan-lemon-chicken-potatoes', 'black-bean-tacos-pickled-onions',
    'weeknight-beef-chili', 'teriyaki-salmon-rice-bowls', 'chickpea-coconut-curry',
    'sausage-greens-pasta'
  ];
  v_days constant smallint[] := array[0, 1, 3, 4, 5, null];
  v_slug text;
  i integer;
begin
  -- A password user the capture script signs in as. Obviously fake on purpose.
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  )
  values (
    v_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'demo@localhost', extensions.crypt('demo-password', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
  )
  on conflict (id) do nothing;

  insert into auth.identities (
    id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at
  )
  values (
    v_user, v_user, v_user::text, 'email',
    jsonb_build_object('sub', v_user::text, 'email', 'demo@localhost', 'email_verified', true),
    now(), now(), now()
  )
  on conflict do nothing;

  -- The sign-up trigger files the account as pending; approve it.
  update public.account_approvals set approved_at = now()
  where user_id = v_user and approved_at is null;

  insert into public.households (id, name) values (v_h, 'The Sample Kitchen')
  on conflict (id) do nothing;
  if not exists (select 1 from public.stores where household_id = v_h) then
    perform public.seed_household(v_h);
  end if;
  insert into public.household_members (household_id, user_id, role)
  values (v_h, v_user, 'owner')
  on conflict (household_id, user_id) do nothing;
  insert into public.profiles (user_id, display_name) values (v_user, 'Sam')
  on conflict (user_id) do nothing;
  select id into v_store from public.stores where household_id = v_h and is_default;

  foreach v_slug in array v_slugs loop
    insert into public.recipes (id, household_id, created_by, is_favorite)
    values (
      md5('sample-kitchen-recipe:' || v_slug)::uuid, v_h, v_user,
      v_slug in ('weeknight-beef-chili', 'teriyaki-salmon-rice-bowls')
    )
    on conflict (id) do nothing;

    insert into public.recipe_versions (
      id, recipe_id, kind, scope, title, servings, prep_minutes, cook_minutes,
      instructions, notes, created_by
    )
    select md5('sample-kitchen-version:' || v_slug)::uuid,
      md5('sample-kitchen-recipe:' || v_slug)::uuid, 'original', 'household',
      v.title, v.servings, v.prep_minutes, v.cook_minutes, v.instructions, v.notes, v_user
    from public.recipe_versions v
    where v.id = md5('basketful-version:' || v_slug)::uuid
    on conflict (id) do nothing;

    insert into public.recipe_ingredients (
      id, version_id, position, section, raw_text, quantity, quantity_max, unit, name,
      prep_note, is_optional
    )
    select md5('sample-kitchen-ingredient:' || v_slug || ':' || x.position)::uuid,
      md5('sample-kitchen-version:' || v_slug)::uuid, x.position, x.section, x.raw_text,
      x.quantity, x.quantity_max, x.unit, x.name, x.prep_note, x.is_optional
    from public.recipe_ingredients x
    where x.version_id = md5('basketful-version:' || v_slug)::uuid
    on conflict (id) do nothing;

    insert into public.recipe_tags (recipe_id, tag_id, source)
    select md5('sample-kitchen-recipe:' || v_slug)::uuid, t.tag_id, t.source
    from public.recipe_tags t
    where t.recipe_id = md5('basketful-recipe:' || v_slug)::uuid
    on conflict (recipe_id, tag_id) do nothing;
  end loop;

  -- Sunday 2026-09-20; the plans trigger creates the seven plan_days.
  insert into public.plans (id, household_id, week_start, status)
  values (v_plan, v_h, '2026-09-20', 'shopping')
  on conflict (id) do nothing;
  update public.plan_days set has_meal = false, note = 'Dinner out for the birthday'
  where plan_id = v_plan and day = 2 and has_meal;
  update public.plan_days set has_meal = false, note = 'Leftovers night'
  where plan_id = v_plan and day = 6 and has_meal;

  -- Five nights planned, the pasta left in Unscheduled.
  for i in 1..array_length(v_slugs, 1) loop
    insert into public.plan_recipes (id, plan_id, recipe_id, version_id, day, position)
    values (
      md5('the-sample-kitchen:plan-recipe:' || v_slugs[i])::uuid, v_plan,
      md5('sample-kitchen-recipe:' || v_slugs[i])::uuid,
      md5('sample-kitchen-version:' || v_slugs[i])::uuid, v_days[i], 0
    )
    on conflict (id) do nothing;
  end loop;

  -- The list, through the same RPC the app uses. The app hands it rows from
  -- lib/ingredients/merge.ts; here the same shape is summed in SQL, by catalog
  -- name (alias-aware) and unit, which is enough for a demo.
  perform public.generate_plan_items(v_plan, coalesce((
    select jsonb_agg(row_to_json(g)::jsonb order by g.category, g.name)
    from (
      select coalesce(c.canonical_name, i.name) as name,
        v_store as store_id,
        case when count(distinct i.unit) <= 1 then sum(i.quantity) end as quantity,
        case when count(distinct i.unit) <= 1 then min(i.unit) end as unit,
        case when count(distinct i.unit) <= 1 and sum(i.quantity) is not null then
          trim(trailing '.' from trim(trailing '0' from round(sum(i.quantity), 2)::text))
            || coalesce(' ' || min(i.unit), '')
        end as quantity_display,
        null::text as purchase_display,
        coalesce(min(c.category), min(m.category), 'Other') as category,
        coalesce(bool_or(c.is_staple), false) as is_staple,
        coalesce(bool_or(c.is_liquid), false) as is_liquid,
        bool_and(i.is_optional) as is_optional,
        jsonb_agg(jsonb_build_object(
          'recipe_id', pr.recipe_id, 'version_id', pr.version_id, 'title', v.title,
          'raw_text', i.raw_text, 'quantity', i.quantity, 'unit', i.unit, 'multiplier', 1
        )) as sources
      from public.plan_recipes pr
      join public.recipe_versions v on v.id = pr.version_id
      join public.recipe_ingredients i on i.version_id = pr.version_id
      left join public.ingredient_catalog c
        on c.household_id = v_h and (c.canonical_name = i.name or i.name = any (c.aliases))
      -- Ingredients the starter catalog does not know still belong in an aisle.
      left join (values
        ('avocado', 'Produce'), ('baby spinach', 'Produce'), ('carrots', 'Produce'),
        ('cucumber', 'Produce'), ('fresh ginger', 'Produce'), ('kale', 'Produce'),
        ('red onion', 'Produce'), ('small potatoes', 'Produce'),
        ('Italian sausage', 'Meat & Seafood'), ('salmon fillets', 'Meat & Seafood'),
        ('cotija', 'Dairy & Eggs'), ('shelled edamame', 'Frozen'),
        ('beef broth', 'Canned'), ('coconut milk', 'Canned'), ('crushed tomatoes', 'Canned'),
        ('kidney beans', 'Canned'), ('apple cider vinegar', 'Pantry'), ('rice vinegar', 'Pantry'),
        ('sesame seeds', 'Pantry'), ('short pasta', 'Pantry'), ('short-grain rice', 'Pantry'),
        ('curry powder', 'Spices')
      ) as m (name, category) on m.name = i.name
      where pr.plan_id = v_plan
      group by coalesce(c.canonical_name, i.name)
    ) g
  ), '[]'::jsonb));

  -- A list in use: a few things already in the basket, and one manual add.
  update public.plan_items set is_checked = true
  where plan_id = v_plan and name in ('lemon', 'garlic', 'yellow onion', 'olive oil', 'egg');
  update public.plan_items set is_checked = true
  where plan_id = v_plan and category = 'Produce' and position < 3 and not is_checked;
  insert into public.plan_items (id, plan_id, store_id, name, category, is_manual, position)
  values (md5('the-sample-kitchen:manual-item')::uuid, v_plan, v_store, 'Paper towels', 'Household', true, 999)
  on conflict (id) do nothing;
end;
$demo$;
