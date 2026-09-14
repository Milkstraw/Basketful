-- P0-08: plan isolation, the seven-day trigger, the realtime publication,
-- and the recipe-images bucket prefix rule from spec section 10.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-00000000000b', 'owner');
insert into public.plans (id, household_id, week_start) values
  ('30000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', '2026-09-13'),
  ('40000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', '2026-09-13');
insert into public.plan_items (plan_id, name) values
  ('40000000-0000-0000-0000-000000000000', 'B milk');
insert into storage.objects (bucket_id, name, owner) values
  ('recipe-images', '20000000-0000-0000-0000-000000000000/b.jpg', '00000000-0000-0000-0000-00000000000b');

select is(
  (select count(*) from public.plan_days where plan_id = '30000000-0000-0000-0000-000000000000'),
  7::bigint,
  'creating a plan creates its seven day rows'
);
select is(
  (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'plan_items'),
  1::bigint,
  'plan_items is in the supabase_realtime publication'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;

select results_eq(
  $$ select household_id from public.plans $$,
  $$ values ('10000000-0000-0000-0000-000000000000'::uuid) $$,
  'A sees only their own plan'
);
select is((select count(*) from public.plan_days), 7::bigint, 'A sees only their own plan days');
select is((select count(*) from public.plan_items), 0::bigint, 'A cannot see B''s list items');
select throws_ok(
  $$ insert into public.plan_items (plan_id, name) values ('40000000-0000-0000-0000-000000000000', 'sneaky') $$,
  '42501', null, 'A cannot add items to B''s plan'
);
insert into public.plan_items (plan_id, name) values ('30000000-0000-0000-0000-000000000000', 'A onions');
select results_eq(
  $$ select name from public.plan_items $$,
  $$ values ('A onions') $$,
  'A can add items to their own plan'
);

-- Storage prefix rule (section 10).
select is(
  (select count(*) from storage.objects where bucket_id = 'recipe-images'),
  0::bigint,
  'A cannot read recipe-images/<household B>/'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('recipe-images', '20000000-0000-0000-0000-000000000000/x.jpg', '00000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'A cannot upload to recipe-images/<household B>/'
);
insert into storage.objects (bucket_id, name, owner)
  values ('recipe-images', '10000000-0000-0000-0000-000000000000/r.jpg', '00000000-0000-0000-0000-00000000000a');
select results_eq(
  $$ select name from storage.objects where bucket_id = 'recipe-images' $$,
  $$ values ('10000000-0000-0000-0000-000000000000/r.jpg') $$,
  'A can upload to and read their own household prefix'
);

select * from finish();
rollback;
