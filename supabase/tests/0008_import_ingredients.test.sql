-- P1-11: creating an imported recipe (locked original) inserts its
-- ingredients in the same call, while a locked original's ingredients stay
-- closed to later writes by anyone but service_role.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a2', 'member');

create temp table saved (recipe_id uuid, version_id uuid, updated timestamptz);
grant all on saved to authenticated, service_role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ insert into saved select * from public.save_recipe_version(
       'original', '{"title":"Tortilla"}',
       '[{"raw_text":"7 large eggs","quantity":7,"name":"egg"},
         {"raw_text":"1 cup olive oil","quantity":1,"unit":"cup","name":"olive oil"}]',
       p_household_id => '10000000-0000-0000-0000-000000000000',
       p_recipe => '{"source_url":"https://smittenkitchen.com/t","source_url_normalized":"smittenkitchen.com/t"}') $$,
  'an import saves its locked original with ingredients in one call'
);
select results_eq(
  $$ select v.is_locked, (select count(*) from public.recipe_ingredients i where i.version_id = v.id)
     from saved s join public.recipe_versions v on v.id = s.version_id $$,
  $$ values (true, 2::bigint) $$,
  'the original is locked and has both ingredients'
);

-- Later transactions see the version as older than now(). pgTAP runs in one
-- transaction, so age the row instead (service_role passes the lock trigger).
reset role;
set local role service_role;
update public.recipe_versions set created_at = now() - interval '1 minute'
where id = (select version_id from saved);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ insert into public.recipe_ingredients (version_id, position, raw_text, name)
     values ((select version_id from saved), 2, 'salt', 'salt') $$,
  '42501',
  null,
  'the author cannot add ingredients to their locked original afterwards'
);
select throws_ok(
  $$ select public.save_recipe_version('original', '{"title":"Tortilla, edited"}', '[]',
       p_recipe_id => (select recipe_id from saved)) $$,
  null,
  null,
  'nor replace them through the RPC'
);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select throws_ok(
  $$ insert into public.recipe_ingredients (version_id, position, raw_text, name)
     values ((select version_id from saved), 2, 'salt', 'salt') $$,
  '42501',
  null,
  'and another household member cannot either'
);

select * from finish();
rollback;
