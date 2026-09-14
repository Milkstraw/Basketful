-- 0011: Vegetarian is one global tag, in Diet.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

select results_eq(
  $$ select family, slug from public.tags where household_id is null and label = 'Vegetarian' $$,
  $$ values ('diet', 'vegetarian') $$,
  'exactly one Vegetarian tag, in the diet family'
);
select is_empty(
  $$ select 1 from public.tags where slug = 'vegetarian-diet' $$,
  'the duplicate diet tag is gone'
);
select is_empty(
  $$ select 1 from public.tags where household_id is null and family = 'protein' and slug = 'vegetarian' $$,
  'Protein no longer lists Vegetarian'
);

select * from finish();
rollback;
