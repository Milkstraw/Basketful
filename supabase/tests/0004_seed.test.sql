-- P0-09: the seed is present and shaped as spec 4.1, 4.2, 4.7, 4.8 describe.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select results_eq(
  $$ select name, default_servings from public.households where id = '11111111-1111-1111-1111-111111111111' $$,
  $$ values ('Home', 4::numeric) $$,
  'one household with default_servings 4'
);
select results_eq(
  $$ select name, position, is_default from public.stores where household_id = '11111111-1111-1111-1111-111111111111' order by position $$,
  $$ values ('Winco', 0, true), ('Costco', 1, false) $$,
  'Winco is the default store, Costco second'
);
select is(
  (select aisle_order[1] || ' .. ' || aisle_order[12] from public.stores where name = 'Winco'),
  'Produce .. Other',
  'stores carry the twelve-aisle default order'
);
select results_eq(
  $$ select family, count(*) from public.tags where household_id is null group by family order by family $$,
  $$ values ('cuisine', 15::bigint), ('diet', 6::bigint), ('dish_type', 18::bigint), ('protein', 6::bigint) $$,
  'global tag vocabulary has every family from spec 4.1'
);
select ok(
  exists (select 1 from public.tags where slug = 'bbq' and 'bbq' = any(synonyms))
    and exists (select 1 from public.tags where slug = 'grill' and 'bbq' = any(synonyms)),
  'a synonym can point at more than one tag'
);
select results_eq(
  $$ select canonical_name, is_staple, purchase_unit from public.ingredient_catalog
     where household_id = '11111111-1111-1111-1111-111111111111' and canonical_name in ('salt', 'milk', 'egg') order by canonical_name $$,
  $$ values ('egg', false, 'dozen'), ('milk', false, 'gallon'), ('salt', true, null::text) $$,
  'catalog has staples and purchase units'
);

select * from finish();
rollback;
