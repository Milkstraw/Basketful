-- #70: profiles hold one display name per account. Readable by the account
-- itself (in a household or not) and by the people it shares a household
-- with; writable only by its owner.
-- Spec: docs/specs/70-household-display-names.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com'),
  ('00000000-0000-0000-0000-0000000000c1', 'pending@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.profiles (user_id, display_name) values
  ('00000000-0000-0000-0000-0000000000a2', 'Sarah'),
  ('00000000-0000-0000-0000-0000000000b1', 'Stranger');

-- A pending account, in no household, writes its own row and reads it back.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
select lives_ok(
  $$ insert into public.profiles (user_id, display_name) values ('00000000-0000-0000-0000-0000000000c1', 'Pat') $$,
  'a pending account saves its own name'
);
select results_eq(
  $$ select display_name from public.profiles $$,
  $$ values ('Pat') $$,
  'and reads back only its own row'
);

-- A household member: their own row, and everyone in their household.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.profiles),
  1,
  'before saving, a member sees only the other member'
);
select lives_ok(
  $$ insert into public.profiles (user_id, display_name) values ('00000000-0000-0000-0000-0000000000a1', 'Will')
     on conflict (user_id) do update set display_name = excluded.display_name $$,
  'a member upserts their own name'
);
select results_eq(
  $$ select display_name from public.profiles order by display_name $$,
  $$ values ('Sarah'), ('Will') $$,
  'and sees both names in the household, not another household''s'
);
select lives_ok(
  $$ update public.profiles set display_name = 'William' where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  'a member renames themselves'
);
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1'),
  'William',
  'and the new name is stored'
);

-- Nobody writes someone else's row.
select throws_ok(
  $$ insert into public.profiles (user_id, display_name) values ('00000000-0000-0000-0000-0000000000b1', 'Forged') $$,
  '42501',
  null,
  'inserting for another user is refused'
);
update public.profiles set display_name = 'Forged' where user_id = '00000000-0000-0000-0000-0000000000a2';
select throws_ok(
  $$ update public.profiles set user_id = '00000000-0000-0000-0000-0000000000a2' where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501',
  null,
  'moving your row to another user is refused'
);
delete from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1';

-- The check refuses what normalizeDisplayName refuses.
select throws_ok(
  $$ update public.profiles set display_name = '' where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23514', null, 'an empty name is refused'
);
select throws_ok(
  $$ update public.profiles set display_name = ' Will' where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23514', null, 'an untrimmed name is refused'
);
select throws_ok(
  $$ update public.profiles set display_name = repeat('x', 31) where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23514', null, '31 characters is refused'
);
select throws_ok(
  $$ update public.profiles set display_name = E'Will\nSmith' where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23514', null, 'a newline is refused'
);
select throws_ok(
  $$ update public.profiles set display_name = E'Will\tSmith' where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '23514', null, 'a tab is refused'
);
select lives_ok(
  $$ update public.profiles set display_name = 'Zoë ' || repeat('x', 26) where user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '30 characters with non-ASCII is accepted'
);

-- A member of the other household sees only their own row.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select results_eq(
  $$ select display_name from public.profiles $$,
  $$ values ('Stranger') $$,
  'another household sees only its own'
);

-- anon reads nothing.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is((select count(*)::int from public.profiles), 0, 'anon reads no profiles');

reset role;
-- Rows the update tried to forge, and the delete tried to remove, are untouched.
select is(
  (select display_name from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a2'),
  'Sarah',
  'updating another member''s row changed nothing'
);
select is(
  (select count(*)::int from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1'),
  1,
  'and there is no delete policy'
);

-- admin_reject_account deletes the auth user; the profile goes with it.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c1';
select is(
  (select count(*)::int from public.profiles where user_id = '00000000-0000-0000-0000-0000000000c1'),
  0,
  'deleting the user deletes the profile'
);

select * from finish();
rollback;
