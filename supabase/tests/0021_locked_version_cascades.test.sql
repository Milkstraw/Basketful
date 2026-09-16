-- Locked originals no longer block deleting their household, recipe, or author.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.recipes (id, household_id, created_by) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1'),
  ('30000000-0000-0000-0000-00000000000c', '20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1');
insert into public.recipe_versions (id, recipe_id, kind, scope, title, created_by, is_locked) values
  ('40000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'original', 'household', 'A imported', '00000000-0000-0000-0000-0000000000a2', true),
  ('40000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 'original', 'household', 'B imported', '00000000-0000-0000-0000-0000000000a1', true),
  ('40000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-00000000000c', 'original', 'household', 'C imported', '00000000-0000-0000-0000-0000000000a1', true);

-- Still locked against direct changes.
select throws_ok(
  $$ update public.recipe_versions set title = 'changed' where id = '40000000-0000-0000-0000-00000000000a' $$,
  'P0001', null, 'a locked original still cannot be edited'
);
select throws_ok(
  $$ update public.recipe_versions set created_by = '00000000-0000-0000-0000-0000000000a1'
     where id = '40000000-0000-0000-0000-00000000000a' $$,
  'P0001', null, 'nor handed to another author'
);
select throws_ok(
  $$ update public.recipe_versions set created_by = null, title = 'sneaky'
     where id = '40000000-0000-0000-0000-00000000000a' $$,
  'P0001', null, 'nor edited alongside clearing its author'
);
select throws_ok(
  $$ delete from public.recipe_versions where id = '40000000-0000-0000-0000-00000000000a' $$,
  'P0001', null, 'nor deleted while its recipe exists'
);

-- Deleting the author clears created_by.
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-0000-0000-0000000000a2' $$,
  'a user who authored a locked original can be deleted'
);
select is(
  (select created_by from public.recipe_versions where id = '40000000-0000-0000-0000-00000000000a'),
  null, 'and the locked original stays, unattributed'
);

-- Deleting a recipe or a household takes its locked original with it.
select lives_ok(
  $$ delete from public.recipes where id = '30000000-0000-0000-0000-00000000000b' $$,
  'a recipe with a locked original can be deleted'
);
select lives_ok(
  $$ delete from public.households where id = '20000000-0000-0000-0000-000000000000' $$,
  'a household with a locked original can be deleted'
);

select * from finish();
rollback;
