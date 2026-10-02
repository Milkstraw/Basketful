-- Each user records the release notes they have seen, and only their own.
-- Spec: docs/specs/REL-01-05-release-notes.md.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.user_settings (user_id, last_seen_version) values
  ('00000000-0000-0000-0000-0000000000b1', '1.0.0');

select has_column('public', 'user_settings', 'last_seen_version', 'the column exists');
select col_is_null('public', 'user_settings', 'last_seen_version', 'and is nullable');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- The app's write: an upsert of the user's own row, which may not exist yet.
insert into public.user_settings (user_id, last_seen_version)
values ('00000000-0000-0000-0000-0000000000a1', '1.0.0')
on conflict (user_id) do update set last_seen_version = excluded.last_seen_version;

select is(
  (select last_seen_version from public.user_settings
   where user_id = '00000000-0000-0000-0000-0000000000a1'),
  '1.0.0',
  'a user records their own'
);

select is_empty(
  $$select 1 from public.user_settings where user_id = '00000000-0000-0000-0000-0000000000b1'$$,
  'another user''s row cannot be read'
);

update public.user_settings set last_seen_version = '9.9.9'
where user_id = '00000000-0000-0000-0000-0000000000b1';

select throws_ok(
  $$insert into public.user_settings (user_id, last_seen_version)
    values ('00000000-0000-0000-0000-0000000000b1', '9.9.9')$$,
  '42501',
  null,
  'nor written as a new row'
);

reset role;
select is(
  (select last_seen_version from public.user_settings
   where user_id = '00000000-0000-0000-0000-0000000000b1'),
  '1.0.0',
  'nor changed by an update'
);

select * from finish();
rollback;
