-- P2-06: regeneration keeps checks and manual rows (spec 4.7, 10).
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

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
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-13');

create temp view items as
select name, store_id, quantity_display, is_checked, is_skipped, is_manual, position,
       jsonb_array_length(sources) as source_count
from public.plan_items where plan_id = '30000000-0000-0000-0000-000000000000';
grant select on items to authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- A manual item at Costco, then the first generation.
insert into public.plan_items (plan_id, store_id, name, is_manual)
values ('30000000-0000-0000-0000-000000000000', '60000000-0000-0000-0000-00000000000b', 'dish soap', true);

select lives_ok(
  $$ select public.generate_plan_items('30000000-0000-0000-0000-000000000000', '[
    {"name":"yellow onion","store_id":"60000000-0000-0000-0000-00000000000a","quantity":2,"unit":null,
     "quantity_display":"2","purchase_display":null,"category":"Produce","is_staple":false,"is_optional":false,
     "sources":[{"recipe_id":"r1"},{"recipe_id":"r2"}]},
    {"name":"milk","store_id":"60000000-0000-0000-0000-00000000000a","quantity":3,"unit":"cup",
     "quantity_display":"3 cups","purchase_display":"¾ quart","category":"Dairy & Eggs","is_staple":false,
     "is_optional":false,"sources":[{"recipe_id":"r1"}]},
    {"name":"salt","store_id":"60000000-0000-0000-0000-00000000000a","quantity":null,"unit":null,
     "quantity_display":null,"purchase_display":null,"category":"Spices","is_staple":true,"is_optional":false,
     "sources":[{"recipe_id":"r2"}]}
  ]'::jsonb) $$,
  'first generation'
);
select results_eq(
  $$ select name, quantity_display, is_manual, position, source_count from items order by is_manual, position $$,
  $$ values ('yellow onion', '2', false, 0, 2), ('milk', '3 cups', false, 1, 1), ('salt', null, false, 2, 1),
            ('dish soap', null, true, 0, 0) $$,
  'rows are written in order with their sources; the manual item is there too'
);
select isnt(
  (select generated_at from public.plans where id = '30000000-0000-0000-0000-000000000000'),
  null,
  'generated_at is set'
);

-- Shopping starts: onion checked, salt skipped, the manual item checked.
update public.plan_items set is_checked = true where name in ('yellow onion', 'dish soap');
update public.plan_items set is_skipped = true where name = 'salt';

-- Recipe 1 removed: milk is gone, onion drops to 1, salt stays; onion's catalog store is now Costco.
select lives_ok(
  $$ select public.generate_plan_items('30000000-0000-0000-0000-000000000000', '[
    {"name":"salt","store_id":"60000000-0000-0000-0000-00000000000a","quantity":null,"unit":null,
     "quantity_display":null,"purchase_display":null,"category":"Spices","is_staple":true,"is_optional":false,
     "sources":[{"recipe_id":"r2"}]},
    {"name":"yellow onion","store_id":"60000000-0000-0000-0000-00000000000b","quantity":1,"unit":null,
     "quantity_display":"1","purchase_display":null,"category":"Produce","is_staple":false,"is_optional":false,
     "sources":[{"recipe_id":"r2"}]}
  ]'::jsonb) $$,
  'regenerate after the plan changed'
);
select results_eq(
  $$ select name, quantity_display, is_checked, is_skipped from items where not is_manual order by position $$,
  $$ values ('salt', null, false, true), ('yellow onion', '1', true, false) $$,
  'regeneration keeps is_checked and is_skipped on rows that still exist and updates quantities'
);
select is(
  (select count(*) from items where name = 'milk'),
  0::bigint,
  'a row whose recipe was removed is deleted'
);
select is(
  (select store_id from items where name = 'yellow onion'),
  '60000000-0000-0000-0000-00000000000b'::uuid,
  'a recipe item whose catalog store changed moves to the new store'
);
select results_eq(
  $$ select name, store_id, is_checked from items where is_manual $$,
  $$ values ('dish soap', '60000000-0000-0000-0000-00000000000b'::uuid, true) $$,
  'manual rows are never touched and keep their store'
);

-- The same name at both stores: the exact-store row keeps its check, the other is new.
select public.generate_plan_items('30000000-0000-0000-0000-000000000000', '[
  {"name":"yellow onion","store_id":"60000000-0000-0000-0000-00000000000a","quantity":1,"sources":[]},
  {"name":"yellow onion","store_id":"60000000-0000-0000-0000-00000000000b","quantity":1,"sources":[]}
]'::jsonb);
select results_eq(
  $$ select store_id, is_checked from items where name = 'yellow onion' order by position $$,
  $$ values ('60000000-0000-0000-0000-00000000000a'::uuid, false),
            ('60000000-0000-0000-0000-00000000000b'::uuid, true) $$,
  'an exact store match wins over a moved row, whatever the order'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.generate_plan_items('30000000-0000-0000-0000-000000000000', '[]'::jsonb) $$,
  'P0002', null,
  'another household cannot write our list'
);

select * from finish();
rollback;
