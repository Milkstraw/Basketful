-- P7-06: admin_system_state and the keep-alive heartbeat (spec 14 item 4).
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ad', 'admin@example.com'),
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com');
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');

set local role anon;
select throws_ok(
  $$ select public.admin_system_state() $$, '42501', null,
  'anon cannot call admin_system_state');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.admin_system_state() $$, '42501', 'not permitted',
  'a non-admin cannot call admin_system_state');
select is(
  (select count(*)::int from public.system_heartbeat), 0,
  'an authenticated caller cannot read system_heartbeat: RLS with no policy shows nothing');
select throws_ok(
  $$ insert into public.system_heartbeat (name, last_run_at) values ('keepalive', now()) $$,
  '42501', null, 'an authenticated caller cannot write system_heartbeat either');
reset role;

-- Counts are asserted as deltas, not absolutes: this runs against whatever
-- database it finds, and a laptop's has dev data in it (see 0004_seed.test.sql).
create temp table before_state (doc jsonb) on commit drop;
grant insert, select on before_state to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
insert into before_state select public.admin_system_state();
reset role;

insert into public.households (id, name) values
  ('20000000-0000-0000-0000-00000000000a', 'House A');
insert into public.household_members (household_id, user_id, role) values
  ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner');
-- Two recipes, one imported this week and one imported long ago.
insert into public.recipes (household_id, source_url, source_url_normalized, imported_at) values
  ('20000000-0000-0000-0000-00000000000a', 'https://example.com/new', 'example.com/new', now()),
  ('20000000-0000-0000-0000-00000000000a', 'https://example.com/old', 'example.com/old',
   now() - interval '30 days');

set local role authenticated;
select results_eq(
  $$ select (s.doc ->> 'households')::int - (b.doc ->> 'households')::int,
            (s.doc ->> 'members')::int - (b.doc ->> 'members')::int,
            (s.doc ->> 'recipes')::int - (b.doc ->> 'recipes')::int,
            (s.doc ->> 'imports_this_week')::int - (b.doc ->> 'imports_this_week')::int
     from before_state b, (select public.admin_system_state() as doc) s $$,
  $$ values (1, 1, 2, 1) $$,
  'the counts follow the fixture data, and a 30-day-old import is not this week');
select is(
  (select public.admin_system_state() ->> 'keepalive_last_run'), null,
  'a keep-alive that has never run reads as null, not an empty timestamp');

-- The panel is counts and a timestamp. Nothing here may carry a household
-- name, an email, or a row from anybody's data.
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.admin_system_state()) k),
  array['households', 'imports_this_week', 'keepalive_last_run', 'members', 'recipes'],
  'the result holds exactly the five documented keys and nothing else');
select is(
  (select count(*)::int from jsonb_each(public.admin_system_state()) e
   where e.key <> 'keepalive_last_run' and jsonb_typeof(e.value) <> 'number'),
  0,
  'every value but the timestamp is a number, so no name or email can ride along');
reset role;

-- The keep-alive's own write, as the service role does it.
insert into public.system_heartbeat (name, last_run_at)
values ('keepalive', '2026-09-18T09:00:04Z')
on conflict (name) do update set last_run_at = excluded.last_run_at;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}', true);
select is(
  (select (public.admin_system_state() ->> 'keepalive_last_run')::timestamptz),
  '2026-09-18T09:00:04Z'::timestamptz,
  'once it has run, the panel reads its timestamp');
reset role;

select * from finish();
rollback;
