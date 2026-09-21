-- P7-05: admin_list_members, the membership area's one read (spec 14).
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- House A has a1. House B has nobody. e1 is approved with no household, f1 is
-- not approved and must not appear at all.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000e1', 'e1@example.com'),
  ('00000000-0000-0000-0000-0000000000f1', 'f1@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
update public.account_approvals set approved_at = now()
where user_id <> '00000000-0000-0000-0000-0000000000f1';
insert into public.households (id, name) values
  ('20000000-0000-0000-0000-00000000000a', 'House A'),
  ('20000000-0000-0000-0000-00000000000b', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');

set local role anon;
select throws_ok(
  $$ select public.admin_list_members() $$, '42501', null,
  'anon cannot call admin_list_members');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.admin_list_members() $$, '42501', 'not permitted',
  'a non-admin cannot call admin_list_members');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
-- Scoped to this file's fixtures: the function lists every household in the
-- database, and a laptop's database has dev data in it (see 0004_seed.test.sql).
select results_eq(
  $$ select household_name, email, role from public.admin_list_members()
     where household_id in ('20000000-0000-0000-0000-00000000000a',
                            '20000000-0000-0000-0000-00000000000b')
        or email in ('admin@example.com', 'e1@example.com') $$,
  $$ values ('House A', 'a1@example.com', 'owner'),
            ('House B', null, null),
            (null, 'admin@example.com', null),
            (null, 'e1@example.com', null) $$,
  'every household with its members, an empty household, and the accounts with no household');
select is(
  (select count(*)::int from public.admin_list_members() where email = 'f1@example.com'),
  0,
  'an account that is not approved is not offered as somebody to place');
reset role;

select * from finish();
rollback;
