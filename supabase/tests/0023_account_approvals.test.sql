-- P3-10: pending approvals on sign-up, create_household (spec 5).
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

-- p1 stays pending, a1 gets approved, b1 is an existing household member.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@example.com'),
  ('00000000-0000-0000-0000-0000000000c1', 'p1@example.com');
insert into public.households (id, name) values ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.household_members (household_id, user_id, role) values
  ('20000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.stores (household_id, name, is_default) values
  ('20000000-0000-0000-0000-000000000000', 'Safeway', true);

select results_eq(
  $$ select email, approved_at is null from public.account_approvals
     where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1')
     order by email $$,
  $$ values ('a1@example.com', true), ('p1@example.com', true) $$,
  'a new account starts pending, with its email'
);

update public.account_approvals set approved_at = now()
where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1');

set local role anon;
select throws_ok(
  $$ select public.create_household('Nope') $$,
  '42501', null,
  'anon cannot call create_household'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select results_eq(
  $$ select approved_at is null from public.account_approvals $$,
  $$ values (true) $$,
  'a pending account sees only its own approval row'
);
select throws_ok(
  $$ select public.create_household('Mine') $$,
  '42501', 'account is not approved',
  'a pending account cannot create a household'
);
update public.account_approvals set approved_at = now();
select results_eq(
  $$ select approved_at is null from public.account_approvals $$,
  $$ values (true) $$,
  'an account cannot approve itself (no update policy, so zero rows change)'
);
select throws_ok(
  $$ select public.seed_household('20000000-0000-0000-0000-000000000000') $$,
  '42501', null,
  'seed_household is not callable by clients'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(
  $$ select public.create_household('Second') $$,
  'BF409', null,
  'a household member cannot create a second household'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
create temp table result (id uuid) on commit drop;
grant insert, select on result to authenticated;
select lives_ok(
  $$ insert into result select public.create_household('  ') $$,
  'an approved account without a household creates one'
);
select results_eq(
  $$ select h.name, m.role from public.households h
     join public.household_members m on m.household_id = h.id
     where h.id = (select id from result) $$,
  $$ values ('Home', 'owner') $$,
  'a blank name becomes Home and the caller is the owner'
);
select results_eq(
  $$ select name, is_default from public.stores $$,
  $$ values ('Grocery store', true) $$,
  'the new household has one default store and cannot see House B''s'
);
select is(
  (select count(*)::int from public.ingredient_catalog where household_id = (select id from result)),
  47,
  'the new household gets the 0004 starter catalog'
);
select is(
  (select aliases from public.ingredient_catalog where canonical_name = 'green onion'),
  '{scallion,scallions,"spring onion","spring onions"}'::text[],
  'catalog aliases arrive as arrays'
);
select throws_ok(
  $$ select public.create_household('Again') $$,
  'BF409', null,
  'the same account cannot create a second household'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.households where id = (select id from result)),
  0,
  'House B cannot see the new household'
);
reset role;

select * from finish();
rollback;
