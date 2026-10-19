-- P2-10: finish_plan marks the plan done and rolls unbought items into next
-- week, once even when called twice (spec 10). Since #133 it leaves cooked
-- stats alone; "Everything's cooked" (0040) counts them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.stores (id, household_id, name, position, is_default) values
  ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', 'Winco', 0, true),
  ('60000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000000', 'Costco', 1, false);

create temp table ids (label text, id uuid);
grant all on ids to authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into ids select 'chili', recipe_id from public.save_recipe_version(
  'original', '{"title":"Chili","servings":4}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000');
insert into ids select 'tacos', recipe_id from public.save_recipe_version(
  'original', '{"title":"Tacos","servings":2}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000');

-- This week: chili twice (Monday and Thursday) and tacos once.
select public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-13', 1, 1::smallint);
select public.add_recipe_to_week((select id from ids where label = 'chili'), null, '2026-09-13', 1, 4::smallint);
select public.add_recipe_to_week((select id from ids where label = 'tacos'), null, '2026-09-13', 1);
insert into ids select 'plan', id from public.plans where week_start = '2026-09-13';

insert into public.plan_items (plan_id, store_id, name, quantity_display, category, is_checked, is_skipped, position)
select (select id from ids where label = 'plan'), s, n, q, c, ch, sk, pos
from (values
  ('60000000-0000-0000-0000-00000000000a'::uuid, 'yellow onion', '2', 'Produce', true, false, 0),
  ('60000000-0000-0000-0000-00000000000a'::uuid, 'salt', null, 'Spices', false, true, 1),
  ('60000000-0000-0000-0000-00000000000b'::uuid, 'milk', '3 cups', 'Dairy & Eggs', false, false, 2),
  ('60000000-0000-0000-0000-00000000000a'::uuid, 'cilantro', null, 'Produce', false, false, 3)
) as v(s, n, q, c, ch, sk, pos);

-- Next week already has cilantro at Winco: not duplicated by the roll-over.
insert into public.plans (household_id, week_start)
values ('10000000-0000-0000-0000-000000000000', '2026-09-20');
insert into public.plan_items (plan_id, store_id, name, is_manual)
select id, '60000000-0000-0000-0000-00000000000a', 'cilantro', true
from public.plans where week_start = '2026-09-20';

select is(
  public.finish_plan((select id from ids where label = 'plan'), true),
  (select id from public.plans where week_start = '2026-09-20'),
  'first call returns next week''s plan'
);
select is(
  public.finish_plan((select id from ids where label = 'plan'), true),
  null,
  'second call is a no-op and returns null'
);

select is(
  (select status from public.plans where id = (select id from ids where label = 'plan')),
  'done',
  'the plan is done'
);
select results_eq(
  $$ select cooked_count from public.recipes r join ids on ids.id = r.id order by ids.label $$,
  $$ values (0), (0) $$,
  'finishing shopping does not count recipes as cooked (#133)'
);
select is(
  (select count(*) from public.recipes where last_cooked_at is not null
     and household_id = '10000000-0000-0000-0000-000000000000'),
  0::bigint,
  'finishing shopping does not set last_cooked_at (#133)'
);
select results_eq(
  $$ select it.name, it.store_id, it.quantity_display, it.category, it.is_manual
     from public.plan_items it join public.plans p on p.id = it.plan_id
     where p.week_start = '2026-09-20' order by it.position, it.name $$,
  $$ values ('cilantro', '60000000-0000-0000-0000-00000000000a'::uuid, null, 'Other', true),
            ('milk', '60000000-0000-0000-0000-00000000000b'::uuid, '3 cups', 'Dairy & Eggs', true) $$,
  'only unchecked, unskipped items roll over, once, as manual items keeping their store'
);

-- Without roll-over: next week is not created and nothing moves.
insert into public.plans (id, household_id, week_start)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000', '2026-10-04');
insert into public.plan_items (plan_id, name) values ('30000000-0000-0000-0000-000000000001', 'garlic');
select is(
  public.finish_plan('30000000-0000-0000-0000-000000000001', false),
  null,
  'finishing without roll-over returns null'
);
select is(
  (select count(*) from public.plans where week_start = '2026-10-11'),
  0::bigint,
  'no next-week plan is created without roll-over'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.finish_plan((select id from ids where label = 'plan'), true) $$,
  'P0002', null,
  'another household cannot finish our plan'
);

select * from finish();
rollback;
