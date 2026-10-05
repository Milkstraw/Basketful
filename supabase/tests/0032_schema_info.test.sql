-- #87: schema_info is readable by signed-in users and writable by migrations only.
-- Spec: docs/specs/87-schema-version-check.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com');

-- Read as the migration role, which RLS does not filter: the whole table.
select is((select count(*)::int from public.schema_info), 1, 'one row');
select cmp_ok((select schema_version from public.schema_info), '>=', 32, 'recorded at least 32');
select throws_ok(
  $$insert into public.schema_info (id, schema_version) values (false, 1)$$,
  '23514',
  null,
  'a second row is refused'
);
select is(
  (select relrowsecurity from pg_class where oid = 'public.schema_info'::regclass),
  true,
  'RLS is on'
);
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'schema_info' and cmd <> 'SELECT'),
  0,
  'and there is no insert, update or delete policy'
);

-- The helper never lowers the number and does raise it.
select public.record_schema_version(1);
select cmp_ok((select schema_version from public.schema_info), '>=', 32, 'a lower number does not lower it');
select public.record_schema_version(9999);
select is((select schema_version from public.schema_info), 9999, 'a higher number raises it');
select public.record_schema_version(32);
select is((select schema_version from public.schema_info), 9999, 'and 32 again leaves it');

-- A signed-in user reads it.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.schema_info), 1, 'authenticated can read the row');
select throws_ok($$update public.schema_info set schema_version = 1$$, '42501', null, 'and cannot update it');
select throws_ok($$delete from public.schema_info$$, '42501', null, 'or delete it');
select throws_ok(
  $$insert into public.schema_info (id, schema_version) values (true, 1) on conflict (id) do nothing$$,
  '42501',
  null,
  'or insert into it'
);
select throws_ok($$select public.record_schema_version(1)$$, '42501', null, 'or call the recorder');

-- anon has no access at all.
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$select * from public.schema_info$$, '42501', null, 'anon cannot read it');

select * from finish();
rollback;
