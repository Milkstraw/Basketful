-- P8-02: the demo household lives in seed.sql (local stack only) and is
-- isolated like any other household. `supabase test db` runs after the seed.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

-- Fixed ids, derived as in seed.sql.
create temp table demo_v as
  select md5('sample-kitchen-version:' || s)::uuid as id
  from unnest(array['sheet-pan-lemon-chicken-potatoes', 'black-bean-tacos-pickled-onions',
    'weeknight-beef-chili', 'teriyaki-salmon-rice-bowls', 'chickpea-coconut-curry',
    'sausage-greens-pasta']) s;
grant select on demo_v to anon, authenticated;

select is((select count(*) from public.households where id = md5('the-sample-kitchen')::uuid), 1::bigint,
  'The Sample Kitchen exists once');
-- #70: neither seeded sign-in stops at the name step.
select is((select display_name from public.profiles where user_id = md5('the-sample-kitchen:user')::uuid), 'Sam',
  'the demo user has a name');
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-00000000a0a0', null, true);
select is((select display_name from public.profiles where user_id = '00000000-0000-0000-0000-00000000a0a0'), 'Local tester',
  'a local test user gets a name as it joins');
select is((select count(*) from public.household_members where user_id = md5('the-sample-kitchen:user')::uuid), 1::bigint,
  'the demo user belongs to exactly one household');
select is((select count(*) from public.household_members where household_id = md5('the-sample-kitchen')::uuid), 1::bigint,
  'the demo user is its only member');
select is((select count(*) from public.stores where household_id = md5('the-sample-kitchen')::uuid and is_default), 1::bigint,
  'it has one default store');
select ok((select count(*) from public.ingredient_catalog where household_id = md5('the-sample-kitchen')::uuid) >= 40,
  'it has the standard ingredient catalog');
select ok((select approved_at is not null from public.account_approvals where user_id = md5('the-sample-kitchen:user')::uuid),
  'the demo user is approved, so sign-in skips the waiting screen');

select is((select count(*) from public.plan_days where plan_id = md5('the-sample-kitchen:plan')::uuid), 7::bigint,
  'the plan has seven days');
select ok((select count(*) from public.plan_recipes where plan_id = md5('the-sample-kitchen:plan')::uuid) >= 4,
  'at least four planned recipes');
select ok((select count(*) from public.plan_days where plan_id = md5('the-sample-kitchen:plan')::uuid and not has_meal and note is not null) >= 1,
  'a day is off with a note');
select ok((select count(*) from public.plan_items where plan_id = md5('the-sample-kitchen:plan')::uuid) >= 10,
  'the generated list has at least ten items');
select ok((select generated_at is not null from public.plans where id = md5('the-sample-kitchen:plan')::uuid),
  'the list came through generate_plan_items');
select ok((select bool_or(is_checked) and bool_or(not is_checked) from public.plan_items where plan_id = md5('the-sample-kitchen:plan')::uuid),
  'the list is part checked');
select ok((select count(*) from public.plan_items where plan_id = md5('the-sample-kitchen:plan')::uuid and is_manual) >= 1,
  'the list has a manual item');
select is((select count(*) from public.recipes where household_id = md5('the-sample-kitchen')::uuid), 6::bigint,
  'six household recipes');
select is((select count(*) from public.recipes
           where id in (select md5('sample-kitchen-recipe:' || s)::uuid from unnest(array['weeknight-beef-chili', 'sausage-greens-pasta']) s)
             and household_id is null),
  0::bigint, 'the demo recipes are not global');

-- Two "other" viewers: a member of the other seeded household, then anon.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@example.com');
insert into public.household_members (household_id, user_id, role)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'member');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.households where id = md5('the-sample-kitchen')::uuid), 0::bigint, 'the other household sees no demo households');
select is((select count(*) from public.recipes where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'the other household sees no demo recipes');
select is((select count(*) from public.recipe_versions where id in (select id from demo_v)), 0::bigint, 'the other household sees no demo recipe_versions');
select is((select count(*) from public.recipe_ingredients where version_id in (select id from demo_v)), 0::bigint, 'the other household sees no demo recipe_ingredients');
select is((select count(*) from public.plans where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'the other household sees no demo plans');
select is((select count(*) from public.plan_days where plan_id = md5('the-sample-kitchen:plan')::uuid), 0::bigint, 'the other household sees no demo plan_days');
select is((select count(*) from public.plan_recipes where plan_id = md5('the-sample-kitchen:plan')::uuid), 0::bigint, 'the other household sees no demo plan_recipes');
select is((select count(*) from public.plan_items where plan_id = md5('the-sample-kitchen:plan')::uuid), 0::bigint, 'the other household sees no demo plan_items');
select is((select count(*) from public.stores where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'the other household sees no demo stores');
select is((select count(*) from public.ingredient_catalog where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'the other household sees no demo ingredient_catalog');

reset role;
set local role anon;
select is((select count(*) from public.households where id = md5('the-sample-kitchen')::uuid), 0::bigint, 'anon sees no demo households');
select is((select count(*) from public.recipes where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'anon sees no demo recipes');
select is((select count(*) from public.recipe_versions where id in (select id from demo_v)), 0::bigint, 'anon sees no demo recipe_versions');
select is((select count(*) from public.recipe_ingredients where version_id in (select id from demo_v)), 0::bigint, 'anon sees no demo recipe_ingredients');
select is((select count(*) from public.plans where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'anon sees no demo plans');
select is((select count(*) from public.plan_days where plan_id = md5('the-sample-kitchen:plan')::uuid), 0::bigint, 'anon sees no demo plan_days');
select is((select count(*) from public.plan_recipes where plan_id = md5('the-sample-kitchen:plan')::uuid), 0::bigint, 'anon sees no demo plan_recipes');
select is((select count(*) from public.plan_items where plan_id = md5('the-sample-kitchen:plan')::uuid), 0::bigint, 'anon sees no demo plan_items');
select is((select count(*) from public.stores where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'anon sees no demo stores');
select is((select count(*) from public.ingredient_catalog where household_id = md5('the-sample-kitchen')::uuid), 0::bigint, 'anon sees no demo ingredient_catalog');

select * from finish();
rollback;
