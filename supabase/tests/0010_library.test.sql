-- P1-14: recipes.search_text follows titles, ingredient names, tag labels,
-- notes, and source domain (spec 4.1), prefix search works, and new recipes
-- get round-robin card tints (spec 12).
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner');

create temp table ids (label text, id uuid);
grant all on ids to authenticated;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into ids select 'soup', recipe_id from public.save_recipe_version(
  'original', '{"title":"Weeknight Soup","notes":"Freezes well"}',
  '[{"raw_text":"2 cans tomatoes","quantity":2,"unit":"can","name":"tomatoes"}]',
  p_household_id => '10000000-0000-0000-0000-000000000000',
  p_recipe => '{"source_url":"https://www.seriouseats.com/soup","source_domain":"seriouseats.com"}');

create function pg_temp.matches(q text) returns setof text language sql as $$
  select i.label from ids i join public.recipes r on r.id = i.id
  where r.search_text @@ to_tsquery('simple', q) order by 1
$$;

select results_eq($$ select pg_temp.matches('tomat:*') $$, $$ values ('soup') $$,
  'prefix of an ingredient name matches ("tomat" finds tomatoes)');
select results_eq($$ select pg_temp.matches('weeknight:*') $$, $$ values ('soup') $$,
  'title words match, case-insensitively');
select results_eq($$ select pg_temp.matches('freezes:*') $$, $$ values ('soup') $$, 'notes match');
select results_eq($$ select pg_temp.matches('seriouseats:*') $$, $$ values ('soup') $$,
  'source domain matches');

-- A household variant's new ingredient becomes searchable.
select public.save_recipe_version('variant', '{"title":"Weeknight Soup, ours"}',
  '[{"raw_text":"1 lb chorizo","quantity":1,"unit":"lb","name":"chorizo"}]',
  p_recipe_id => (select id from ids where label = 'soup'));
select results_eq($$ select pg_temp.matches('choriz:*') $$, $$ values ('soup') $$,
  'saving a version refreshes search_text');

-- Tags.
reset role;
insert into public.tags (id, household_id, family, slug, label)
values ('30000000-0000-0000-0000-000000000001', null, 'other', 'test-freezer', 'Freezer Friendly');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.recipe_tags (recipe_id, tag_id, source)
values ((select id from ids where label = 'soup'), '30000000-0000-0000-0000-000000000001', 'user');
select results_eq($$ select pg_temp.matches('friendly:*') $$, $$ values ('soup') $$,
  'adding a tag refreshes search_text');
delete from public.recipe_tags where tag_id = '30000000-0000-0000-0000-000000000001';
select is_empty($$ select pg_temp.matches('friendly:*') $$, 'removing it does too');

-- The search refresh alone does not count as an update for "Recently updated".
reset role;
update public.recipes set updated_at = '2020-01-01' where id = (select id from ids where label = 'soup');
update public.recipes set search_text = to_tsvector('simple', 'x') where id = (select id from ids where label = 'soup');
select is((select updated_at from public.recipes where id = (select id from ids where label = 'soup')),
  '2020-01-01'::timestamptz, 'a search_text-only change keeps updated_at');

-- Tints go round the six-colour palette per household.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into ids select 'r' || n, recipe_id
from generate_series(2, 7) as n,
  lateral public.save_recipe_version('original', jsonb_build_object('title', 'R' || n), '[]',
    p_household_id => '10000000-0000-0000-0000-000000000000');
select results_eq(
  $$ select r.tint from ids i join public.recipes r on r.id = i.id order by i.label <> 'soup', i.label $$,
  $$ values (0::smallint), (1::smallint), (2::smallint), (3::smallint), (4::smallint), (5::smallint), (0::smallint) $$,
  'tints cycle 0..5 in creation order'
);
select throws_ok($$ update public.recipes set tint = 6 where id = (select id from ids where label = 'soup') $$,
  '23514', null, 'tint stays within the palette');

select * from finish();
rollback;
