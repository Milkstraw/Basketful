-- P1-06: save_recipe_version writes tag rows in the same transaction.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com');
insert into public.households (id, name) values ('10000000-0000-0000-0000-000000000000', 'House A');
insert into public.household_members (household_id, user_id, role)
  values ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner');

create temp table saved (recipe_id uuid, version_id uuid, updated timestamptz);
grant all on saved to authenticated;
create temp table t (slug text primary key, id uuid);
insert into t select slug, id from public.tags where household_id is null and slug in ('mexican', 'tacos', 'dairy-free', 'soup');
grant select on t to authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into saved select * from public.save_recipe_version(
  'original', '{"title":"Fish Tacos"}', '[]',
  p_household_id => '10000000-0000-0000-0000-000000000000',
  p_tags => jsonb_build_array(
    jsonb_build_object('tag_id', (select id from t where slug = 'mexican'), 'source', 'auto'),
    jsonb_build_object('tag_id', (select id from t where slug = 'tacos'), 'source', 'user'),
    jsonb_build_object('tag_id', (select id from t where slug = 'dairy-free'), 'source', 'auto', 'is_suppressed', true)
  )
);
select results_eq(
  $$ select t.slug, rt.source, rt.is_suppressed from public.recipe_tags rt
     join t on t.id = rt.tag_id where rt.recipe_id = (select recipe_id from saved) order by t.slug $$,
  $$ values ('dairy-free', 'auto', true), ('mexican', 'auto', false), ('tacos', 'user', false) $$,
  'create writes the given tag rows, including suppressed ones'
);

select lives_ok(
  $$ select public.save_recipe_version('original', '{"title":"Fish Tacos"}', '[]',
       p_recipe_id => (select recipe_id from saved)) $$,
  'a save without p_tags succeeds'
);
select is(
  (select count(*) from public.recipe_tags where recipe_id = (select recipe_id from saved)),
  3::bigint,
  'a save without p_tags leaves tags alone'
);

select lives_ok(
  $$ select public.save_recipe_version('original', '{"title":"Fish Soup"}', '[]',
       p_recipe_id => (select recipe_id from saved),
       p_tags => jsonb_build_array(jsonb_build_object('tag_id', (select id from t where slug = 'soup'), 'source', 'user'))) $$,
  'a save with p_tags succeeds'
);
select results_eq(
  $$ select t.slug from public.recipe_tags rt join t on t.id = rt.tag_id
     where rt.recipe_id = (select recipe_id from saved) $$,
  $$ values ('soup') $$,
  'p_tags replaces the recipe tags wholesale'
);

select * from finish();
rollback;
