-- P1-15: household members add their own tags, in the "Other" family only
-- (spec 4.1), visible to their household and nobody else.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ insert into public.tags (household_id, family, slug, label)
     values ('10000000-0000-0000-0000-000000000000', 'other', 'date-night', 'Date night') $$,
  'a member adds an Other tag to their household'
);
select throws_ok(
  $$ insert into public.tags (household_id, family, slug, label)
     values ('10000000-0000-0000-0000-000000000000', 'cuisine', 'nordic', 'Nordic') $$,
  '42501', null, 'but not to a seeded family'
);
select throws_ok(
  $$ insert into public.tags (household_id, family, slug, label)
     values (null, 'other', 'everyone', 'Everyone') $$,
  '42501', null, 'and not as a global tag'
);
select throws_ok(
  $$ insert into public.tags (household_id, family, slug, label)
     values ('10000000-0000-0000-0000-000000000000', 'other', 'date-night', 'Date Night') $$,
  '23505', null, 'the same slug twice in one household is rejected'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is_empty(
  $$ select 1 from public.tags where slug = 'date-night' $$,
  'another household does not see it'
);
select throws_ok(
  $$ insert into public.tags (household_id, family, slug, label)
     values ('10000000-0000-0000-0000-000000000000', 'other', 'sneaky', 'Sneaky') $$,
  '42501', null, 'nor add tags to our household'
);

select * from finish();
rollback;
