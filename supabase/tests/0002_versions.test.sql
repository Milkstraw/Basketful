-- P0-07 done condition: the spec section 10 database tests for versions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Household A has users A1 and A2; household B has user B.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');

-- R1: imported by A1, locked original, one household variant, one A1-only variant.
-- R2: manual by A1, unlocked original. RB: household B's recipe.
insert into public.recipes (id, household_id, source_url, source_url_normalized, created_by) values
  ('a0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000000',
   'https://example.com/tacos', 'example.com/tacos', '00000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000000',
   null, null, '00000000-0000-0000-0000-0000000000a1'),
  ('b0000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000000',
   null, null, '00000000-0000-0000-0000-0000000000b1');
insert into public.recipe_versions (id, recipe_id, kind, scope, scope_user_id, title, created_by, is_locked) values
  ('c0000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000001', 'original', 'household', null,
   'Tacos', '00000000-0000-0000-0000-0000000000a1', true),
  ('c0000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000001', 'variant', 'household', null,
   'Tacos, our version', '00000000-0000-0000-0000-0000000000a1', false),
  ('c0000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000001', 'variant', 'user',
   '00000000-0000-0000-0000-0000000000a1', 'Tacos, A1 version', '00000000-0000-0000-0000-0000000000a1', false),
  ('c0000000-0000-0000-0000-000000000021', 'a0000000-0000-0000-0000-000000000002', 'original', 'household', null,
   'Chili', '00000000-0000-0000-0000-0000000000a1', false),
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'original', 'household', null,
   'B soup', '00000000-0000-0000-0000-0000000000b1', false);
insert into public.recipe_ingredients (version_id, position, raw_text, name) values
  ('c0000000-0000-0000-0000-000000000011', 0, '1 lb beef', 'beef'),
  ('c0000000-0000-0000-0000-000000000013', 0, '1 lb chicken', 'chicken');
insert into public.tags (household_id, family, slug, label) values
  ('10000000-0000-0000-0000-000000000000', 'other', 'weeknight', 'Weeknight'),
  ('20000000-0000-0000-0000-000000000000', 'other', 'b-only', 'B only');

-- Member of household A cannot read recipes of household B (and vice versa).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
select results_eq(
  -- Curated global recipes (P3-09) are readable by everyone; this is about households.
  $$ select v.title from public.recipe_versions v
     join public.recipes r on r.id = v.recipe_id where r.household_id is not null $$,
  $$ values ('B soup') $$,
  'B sees only their own recipe versions'
);
select results_eq(
  $$ select slug from public.tags where household_id is not null or slug = 'mexican' order by slug $$,
  $$ values ('b-only'), ('mexican') $$,
  'B sees global tags and their own, not A''s'
);
select throws_ok(
  $$ insert into public.tags (household_id, family, slug, label)
     values ('10000000-0000-0000-0000-000000000000', 'other', 'sneaky', 'Sneaky') $$,
  '42501', null, 'B cannot add a tag to household A'
);

-- A2 (the other member) sees the original and the household variant only.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
set local role authenticated;
select results_eq(
  $$ select title from public.recipe_versions where recipe_id = 'a0000000-0000-0000-0000-000000000001' order by title $$,
  $$ values ('Tacos'), ('Tacos, our version') $$,
  'user-scoped variant is invisible to the other member'
);
select is(
  (select count(*) from public.recipe_ingredients where name = 'chicken'),
  0::bigint,
  'ingredients of a user-scoped variant are invisible to the other member'
);
update public.recipe_versions set title = 'x' where id = 'c0000000-0000-0000-0000-000000000011';
update public.recipe_versions set title = 'x' where id = 'c0000000-0000-0000-0000-000000000021';
select results_eq(
  $$ select count(*) from public.recipe_versions where title = 'x' $$,
  $$ values (0::bigint) $$,
  'other member can update neither the locked original nor A1''s manual original'
);
update public.recipe_versions set title = 'Tacos, ours' where id = 'c0000000-0000-0000-0000-000000000012';
select results_eq(
  $$ select title from public.recipe_versions where id = 'c0000000-0000-0000-0000-000000000012' $$,
  $$ values ('Tacos, ours') $$,
  'other member can update the shared household variant'
);
select throws_ok(
  $$ insert into public.recipe_ingredients (version_id, position, raw_text, name)
     values ('c0000000-0000-0000-0000-000000000011', 1, '1 onion', 'onion') $$,
  '42501', null, 'nobody can add ingredients to a locked original'
);

-- A1 (the author) can edit the manual original but not the locked one.
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select is(
  (select count(*) from public.recipe_versions where recipe_id = 'a0000000-0000-0000-0000-000000000001'),
  3::bigint,
  'author sees all three versions of R1'
);
update public.recipe_versions set title = 'Tacos edited' where id = 'c0000000-0000-0000-0000-000000000011';
delete from public.recipe_versions where id = 'c0000000-0000-0000-0000-000000000011';
select results_eq(
  $$ select title from public.recipe_versions where id = 'c0000000-0000-0000-0000-000000000011' $$,
  $$ values ('Tacos') $$,
  'locked original cannot be updated or deleted through the authenticated role'
);
update public.recipe_versions set title = 'Chili, hotter' where id = 'c0000000-0000-0000-0000-000000000021';
select results_eq(
  $$ select title from public.recipe_versions where id = 'c0000000-0000-0000-0000-000000000021' $$,
  $$ values ('Chili, hotter') $$,
  'unlocked manual original can be updated by its author'
);
insert into public.recipe_ingredients (version_id, position, raw_text, name)
  values ('c0000000-0000-0000-0000-000000000021', 0, '2 lb beef', 'beef');
select is(
  (select count(*) from public.recipe_ingredients where version_id = 'c0000000-0000-0000-0000-000000000021'),
  1::bigint,
  'author can add ingredients to their manual original'
);
select throws_ok(
  $$ insert into public.recipe_versions (recipe_id, kind, scope, title)
     values ('a0000000-0000-0000-0000-000000000001', 'variant', 'household', 'second ours') $$,
  '23505', null, 'only one household variant per recipe (NULLS NOT DISTINCT)'
);
select throws_ok(
  $$ insert into public.recipe_versions (recipe_id, kind, scope, scope_user_id, title)
     values ('a0000000-0000-0000-0000-000000000001', 'variant', 'user', '00000000-0000-0000-0000-0000000000a2', 'as A2') $$,
  '42501', null, 'cannot create a user-scoped variant for someone else'
);
select throws_ok(
  $$ insert into public.recipes (household_id, source_url, source_url_normalized)
     values ('10000000-0000-0000-0000-000000000000', 'https://example.com/tacos?utm=x', 'example.com/tacos') $$,
  '23505', null, 'source_url_normalized is unique per household'
);
insert into public.recipe_view_prefs (user_id, recipe_id, version_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000012');
select throws_ok(
  $$ insert into public.recipe_view_prefs (user_id, recipe_id, version_id) values
     ('00000000-0000-0000-0000-0000000000a2', 'a0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000012') $$,
  '42501', null, 'view prefs are per user'
);

-- The lock trigger holds even for roles that bypass RLS, except service_role.
reset role;
select throws_ok(
  $$ update public.recipe_versions set title = 'x' where id = 'c0000000-0000-0000-0000-000000000011' $$,
  'P0001', null, 'trigger rejects updates to a locked original from the postgres role'
);
set local role service_role;
update public.recipe_versions set title = 'Tacos re-imported' where id = 'c0000000-0000-0000-0000-000000000011';
select results_eq(
  $$ select title from public.recipe_versions where id = 'c0000000-0000-0000-0000-000000000011' $$,
  $$ values ('Tacos re-imported') $$,
  'service_role can replace a locked original (re-import path)'
);

select * from finish();
rollback;
