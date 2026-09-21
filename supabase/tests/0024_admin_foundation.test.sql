-- P7-01/P7-02: platform_admins, admin_audit_log, the account queue (spec 14).
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

-- ...ad is the admin, ...b1 an ordinary household member, ...c1 and ...c2 are
-- pending sign-ups (c2 the older of the two), ...a1 is already approved.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com'),
  ('00000000-0000-0000-0000-0000000000c1', 'c1@example.com'),
  ('00000000-0000-0000-0000-0000000000c2', 'c2@example.com'),
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
insert into public.households (id, name) values ('20000000-0000-0000-0000-000000000024', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('20000000-0000-0000-0000-000000000024', '00000000-0000-0000-0000-0000000000b1', 'owner');

-- The add_pending_approval trigger made a row for each. Fix the ordering the
-- queue is asserted on, and approve everyone who is not meant to be pending.
update public.account_approvals set created_at = '2026-01-01T00:00:00Z'
where user_id = '00000000-0000-0000-0000-0000000000c2';
update public.account_approvals set created_at = '2026-02-01T00:00:00Z'
where user_id = '00000000-0000-0000-0000-0000000000c1';
update public.account_approvals set approved_at = '2026-03-01T00:00:00Z'
where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000ad',
                  '00000000-0000-0000-0000-0000000000b1');

select has_column('public', 'platform_admins', 'user_id', 'platform_admins has user_id');
select has_column('public', 'admin_audit_log', 'target_household_id', 'admin_audit_log has target_household_id');
select is(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('public.platform_admins'::regclass, 'public.admin_audit_log'::regclass)),
  true,
  'RLS is enabled on both new tables'
);
select is(
  (select count(*)::int from pg_policies
   where schemaname = 'public' and tablename in ('platform_admins', 'admin_audit_log')
     and cmd <> 'SELECT'),
  0,
  'neither table has an insert, update or delete policy'
);

-- anon --------------------------------------------------------------------
set local role anon;
select is(public.is_platform_admin(), false, 'is_platform_admin() is false for anon, not an error');
select throws_ok(
  $$ select public.admin_list_pending() $$, '42501', null, 'anon cannot call admin_list_pending'
);
select throws_ok(
  $$ select public.admin_approve_account('00000000-0000-0000-0000-0000000000c1') $$,
  '42501', null, 'anon cannot call admin_approve_account'
);
select throws_ok(
  $$ select public.admin_revoke_account('00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'anon cannot call admin_revoke_account'
);
select throws_ok(
  $$ select public.admin_reject_account('00000000-0000-0000-0000-0000000000c1') $$,
  '42501', null, 'anon cannot call admin_reject_account'
);
reset role;

-- a non-admin -------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

select is(public.is_platform_admin(), false, 'is_platform_admin() is false for a household member');
select is(
  (select count(*)::int from public.platform_admins), 0,
  'a non-admin sees zero platform_admins rows, not the admin''s'
);
select is(
  (select count(*)::int from public.admin_audit_log), 0,
  'a non-admin sees zero admin_audit_log rows'
);
select throws_ok(
  $$ insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000b1') $$,
  '42501', null, 'an authenticated caller cannot insert into platform_admins'
);
select throws_ok(
  $$ insert into public.admin_audit_log (actor_user_id, action)
     values ('00000000-0000-0000-0000-0000000000b1', 'nope') $$,
  '42501', null, 'an authenticated caller cannot insert into admin_audit_log'
);
-- No update or delete policy, so these reach no row at all. The admin's row
-- is read back below, which is what proves it survived.
select lives_ok(
  $$ update public.platform_admins set created_at = now() $$,
  'update on platform_admins reaches no row for a non-admin'
);
select lives_ok(
  $$ delete from public.platform_admins $$,
  'delete on platform_admins reaches no row for a non-admin'
);
select throws_ok(
  $$ select public.admin_list_pending() $$, '42501', 'not permitted',
  'a non-admin cannot call admin_list_pending'
);
select throws_ok(
  $$ select public.admin_approve_account('00000000-0000-0000-0000-0000000000c1') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_approve_account'
);
select throws_ok(
  $$ select public.admin_revoke_account('00000000-0000-0000-0000-0000000000a1') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_revoke_account'
);
select throws_ok(
  $$ select public.admin_reject_account('00000000-0000-0000-0000-0000000000c1') $$,
  '42501', 'not permitted', 'a non-admin cannot call admin_reject_account'
);
select throws_ok(
  $$ select public.admin_log('sneak', null, null, '{}'::jsonb) $$,
  '42501', null, 'admin_log is not callable by clients'
);


-- the admin ---------------------------------------------------------------
-- Role flips back to postgres to read data an admin's own RLS hides: the
-- account_approvals select-own policy means the admin cannot see c1's row,
-- and authenticated has no grant on auth.users at all. The RPCs run as the
-- admin; the assertions read the result from outside.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);

select is(public.is_platform_admin(), true, 'is_platform_admin() is true for the admin');
select results_eq(
  $$ select user_id from public.platform_admins $$,
  $$ values ('00000000-0000-0000-0000-0000000000ad'::uuid) $$,
  'an admin sees exactly their own row, and the non-admin''s delete touched nothing'
);
select results_eq(
  $$ select email from public.admin_list_pending() $$,
  $$ values ('c2@example.com'), ('c1@example.com') $$,
  'admin_list_pending returns only unapproved accounts, oldest first'
);
select throws_ok(
  $$ select public.admin_approve_account('00000000-0000-0000-0000-00000000dead') $$,
  'P0002', 'account not found', 'approving a missing account raises P0002'
);
select throws_ok(
  $$ select public.admin_revoke_account('00000000-0000-0000-0000-00000000dead') $$,
  'P0002', 'account not found', 'revoking a missing account raises P0002'
);
select throws_ok(
  $$ select public.admin_reject_account('00000000-0000-0000-0000-00000000dead') $$,
  'P0002', 'account not found', 'rejecting a missing account raises P0002'
);

select public.admin_approve_account('00000000-0000-0000-0000-0000000000c1');

reset role;
create temp table first_approval on commit drop as
  select approved_at from public.account_approvals where user_id = '00000000-0000-0000-0000-0000000000c1';
select isnt((select approved_at from first_approval), null, 'approve sets approved_at');
select results_eq(
  $$ select action, target_user_id, target_household_id, actor_user_id
     from public.admin_audit_log $$,
  $$ values ('approve_account', '00000000-0000-0000-0000-0000000000c1'::uuid, null::uuid,
             '00000000-0000-0000-0000-0000000000ad'::uuid) $$,
  'approve writes one audit row naming the action, the target and the actor'
);

set local role authenticated;
select public.admin_approve_account('00000000-0000-0000-0000-0000000000c1');

reset role;
select is(
  (select approved_at from public.account_approvals where user_id = '00000000-0000-0000-0000-0000000000c1'),
  (select approved_at from first_approval),
  'approving twice leaves approved_at at its first value'
);
select is(
  (select count(*)::int from public.admin_audit_log where action = 'approve_account'),
  2,
  'the second approve still writes a log row, because the log records attempts'
);

set local role authenticated;
select public.admin_revoke_account('00000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ select public.admin_reject_account('00000000-0000-0000-0000-0000000000b1') $$,
  '42501', 'account is a household member',
  'reject refuses an account that is already a household member'
);
select public.admin_reject_account('00000000-0000-0000-0000-0000000000c2');

reset role;
select results_eq(
  $$ select a.approved_at is null,
            (select count(*)::int from public.admin_audit_log where action = 'revoke_account')
     from public.account_approvals a where a.user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  $$ values (true, 1) $$,
  'revoke clears approved_at so the account waits for approval again, and logs'
);
select is(
  (select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000000c2')
  + (select count(*)::int from public.account_approvals where user_id = '00000000-0000-0000-0000-0000000000c2'),
  0,
  'reject deletes both the auth.users row and the account_approvals row'
);
select results_eq(
  $$ select target_user_id, detail ->> 'email' from public.admin_audit_log
     where action = 'reject_account' $$,
  $$ values ('00000000-0000-0000-0000-0000000000c2'::uuid, 'c2@example.com') $$,
  'the reject log row survives the deleted account, naming its id and email'
);

select * from finish();
rollback;
