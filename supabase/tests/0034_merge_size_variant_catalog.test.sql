-- #83: size and packaging variants in the ingredient catalog are merged onto
-- the plain name, per household. Spec: docs/specs/83-list-ignores-sizes.md.
--
-- Fixtures are two households and nothing else is asserted on: the local
-- database is shared, so every read here is scoped to them.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

-- The word rule, on its own.
select is(public.catalog_plain_name('medium carrot'), 'carrot', 'a size goes');
select is(public.catalog_plain_name('small bunch cilantro'), 'cilantro', 'a size and a packaging word go');
select is(public.catalog_plain_name('large cloves garlic'), 'garlic', 'plural packaging goes');
select is(public.catalog_plain_name('jar diced pimento'), 'pimento', 'prep goes once a word did');
select is(public.catalog_plain_name('extra large eggs'), 'eggs', 'two-word size');
select is(public.catalog_plain_name('Extra-Large  Eggs'), 'eggs', 'case and spacing');
select is(public.catalog_plain_name('chopped walnuts'), 'chopped walnuts', 'prep alone is not a size variant');
select is(public.catalog_plain_name('whole nutmeg'), 'whole nutmeg', 'whole is a product, not a size');
select is(public.catalog_plain_name('ground beef'), 'ground beef', 'ground stays');
select is(public.catalog_plain_name('cloves'), 'cloves', 'a lone packaging word stays');
select is(public.catalog_plain_name('large'), 'large', 'a lone size stays');
select is(public.catalog_plain_name('garlic cloves'), 'garlic cloves', 'only leading words go');
select is(public.catalog_plain_name('small bunch of cilantro'), 'cilantro', 'the of after packaging goes');
select is(public.catalog_plain_name('large can of tomatoes'), 'tomatoes', 'a size, packaging and an of');
select is(public.catalog_plain_name('medium grain rice'), 'medium grain rice', 'a size before a variety stays');
select is(public.catalog_plain_name('small curd cottage cheese'), 'small curd cottage cheese', 'small curd stays');
select is(public.catalog_plain_name('medium red beans'), 'red beans', 'a size before anything else goes');

insert into public.households (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'House A'),
  ('20000000-0000-0000-0000-000000000000', 'House B');
insert into public.stores (id, household_id, name, position, is_default) values
  ('60000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000000', 'Winco', 0, true),
  ('60000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000000', 'Costco', 1, false);

-- House A.
insert into public.ingredient_catalog
  (household_id, canonical_name, aliases, category, is_staple, store_id, purchase_unit, purchase_size, created_at)
values
  -- A plain entry exists: its settings win.
  ('10000000-0000-0000-0000-000000000000', 'carrot', '{"carrots"}', 'Produce', false,
   '60000000-0000-0000-0000-00000000000a', null, null, '2026-01-01'),
  ('10000000-0000-0000-0000-000000000000', 'medium carrot', '{"baby carrot"}', 'Other', true,
   '60000000-0000-0000-0000-00000000000c', 'lb', 2, '2026-01-02'),
  ('10000000-0000-0000-0000-000000000000', 'large cloves garlic', '{}', 'Other', false, null, null, null, '2026-01-02'),
  ('10000000-0000-0000-0000-000000000000', 'garlic', '{}', 'Produce', true,
   '60000000-0000-0000-0000-00000000000a', null, null, '2026-01-01'),
  -- No plain entry: renamed, keeping every setting.
  ('10000000-0000-0000-0000-000000000000', 'small bunch cilantro', '{"coriander"}', 'Produce', true,
   '60000000-0000-0000-0000-00000000000c', 'bunch', 1, '2026-01-02'),
  ('10000000-0000-0000-0000-000000000000', 'jar diced pimento', '{}', 'Pantry', false, null, null, null, '2026-01-02'),
  -- Two variants and no plain entry: the earlier is renamed, the later merged in.
  ('10000000-0000-0000-0000-000000000000', 'medium zucchini squash', '{}', 'Produce', true,
   '60000000-0000-0000-0000-00000000000a', null, null, '2026-01-02'),
  ('10000000-0000-0000-0000-000000000000', 'small zucchini squash', '{}', 'Other', false, null, null, null, '2026-01-03'),
  -- Not size variants: left alone.
  ('10000000-0000-0000-0000-000000000000', 'chopped walnuts', '{}', 'Pantry', false, null, null, null, '2026-01-02'),
  ('10000000-0000-0000-0000-000000000000', 'whole nutmeg', '{}', 'Spices', true, null, null, null, '2026-01-02'),
  ('10000000-0000-0000-0000-000000000000', 'cloves', '{}', 'Spices', true, null, null, null, '2026-01-02'),
  ('10000000-0000-0000-0000-000000000000', 'ground beef', '{}', 'Meat', false, null, null, null, '2026-01-02'),
  -- The plain entry only has defaults (the list made it): the typed-in settings are kept.
  ('10000000-0000-0000-0000-000000000000', 'broccoli', '{}', 'Other', false, null, null, null, '2026-01-01'),
  ('10000000-0000-0000-0000-000000000000', 'crowns broccoli', '{}', 'Produce', true,
   '60000000-0000-0000-0000-00000000000c', 'lb', 1, '2026-01-02'),
  -- A size that is a variety: left alone.
  ('10000000-0000-0000-0000-000000000000', 'medium grain rice', '{}', 'Pantry', false, null, null, null, '2026-01-02'),
  -- A variant whose plain name is only House B's.
  ('10000000-0000-0000-0000-000000000000', 'medium onion', '{}', 'Produce', false, null, null, null, '2026-01-02');

-- House B: a household with nothing to merge, and the plain name House A lacks.
insert into public.ingredient_catalog
  (household_id, canonical_name, aliases, category, is_staple, purchase_unit, purchase_size, created_at)
values
  ('20000000-0000-0000-0000-000000000000', 'onion', '{"yellow onion"}', 'Other', true, 'bag', 3, '2026-01-01'),
  ('20000000-0000-0000-0000-000000000000', 'salt', '{"sea salt"}', 'Spices', true, null, null, '2026-01-01');

create temp table b_before on commit drop as
  select canonical_name, aliases, category, is_staple, store_id, purchase_unit, purchase_size, created_at
  from public.ingredient_catalog where household_id = '20000000-0000-0000-0000-000000000000';

select is(public.merge_size_variant_catalog_entries() >= 6, true, 'the merge reports what it merged');

-- A plain entry exists: settings win, the old name and its aliases are kept.
select results_eq(
  $$ select canonical_name, category, is_staple, store_id, aliases from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'carrot' $$,
  $$ values ('carrot', 'Produce', false, '60000000-0000-0000-0000-00000000000a'::uuid,
             '{"carrots","baby carrot","medium carrot"}'::text[]) $$,
  'carrot keeps its own settings and gains medium carrot and its alias'
);
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'medium carrot'),
  0,
  'and medium carrot is gone as an entry'
);
select results_eq(
  $$ select canonical_name, category, is_staple, aliases from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name in ('garlic', 'large cloves garlic') $$,
  $$ values ('garlic', 'Produce', true, '{"large cloves garlic"}'::text[]) $$,
  'garlic absorbs large cloves garlic, and keeps its settings'
);

-- The plain entry has only defaults: it takes the merged entry's settings.
select results_eq(
  $$ select canonical_name, category, store_id, purchase_unit, purchase_size, aliases
     from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'broccoli' $$,
  $$ values ('broccoli', 'Produce', '60000000-0000-0000-0000-00000000000c'::uuid,
             'lb', 1::numeric, '{"crowns broccoli"}'::text[]) $$,
  'broccoli, made with defaults, takes the category, store and purchase unit typed on crowns broccoli'
);
-- ... and a plain entry that has a value keeps it, taking only what it lacks.
select results_eq(
  $$ select category, store_id, purchase_unit, purchase_size from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'carrot' $$,
  $$ values ('Produce', '60000000-0000-0000-0000-00000000000a'::uuid, 'lb', 2::numeric) $$,
  'carrot keeps its category and store and takes the purchase unit it had none of'
);

-- No plain entry: renamed, with every setting and the old name as an alias.
select results_eq(
  $$ select canonical_name, category, is_staple, store_id, purchase_unit, purchase_size, aliases
     from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'cilantro' $$,
  $$ values ('cilantro', 'Produce', true, '60000000-0000-0000-0000-00000000000c'::uuid,
             'bunch', 1::numeric, '{"coriander","small bunch cilantro"}'::text[]) $$,
  'small bunch cilantro becomes cilantro, with its aisle, store, staple flag and purchase unit'
);
select results_eq(
  $$ select canonical_name, category, aliases from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name = 'pimento' $$,
  $$ values ('pimento', 'Pantry', '{"jar diced pimento"}'::text[]) $$,
  'jar diced pimento becomes pimento'
);

-- Two variants and no plain entry.
select results_eq(
  $$ select canonical_name, category, is_staple, store_id, aliases from public.ingredient_catalog
     where household_id = '10000000-0000-0000-0000-000000000000' and canonical_name like '%zucchini squash' $$,
  $$ values ('zucchini squash', 'Produce', true, '60000000-0000-0000-0000-00000000000a'::uuid,
             '{"medium zucchini squash","small zucchini squash"}'::text[]) $$,
  'the earlier variant is renamed and the later one merged into it'
);

-- Not variants: untouched.
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id = '10000000-0000-0000-0000-000000000000'
     and canonical_name in ('chopped walnuts', 'whole nutmeg', 'cloves', 'ground beef', 'medium grain rice')),
  5,
  'names that are not size variants are left alone'
);

-- House A's variant does not take House B's plain entry.
select results_eq(
  $$ select household_id, canonical_name, aliases from public.ingredient_catalog
     where canonical_name = 'onion'
       and household_id in ('10000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000')
     order by household_id $$,
  $$ values ('10000000-0000-0000-0000-000000000000'::uuid, 'onion', '{"medium onion"}'::text[]),
            ('20000000-0000-0000-0000-000000000000'::uuid, 'onion', '{"yellow onion"}'::text[]) $$,
  'each household merges only among its own entries'
);

-- House B had nothing to merge: every row is as it was.
select is(
  (select count(*)::int from public.ingredient_catalog c
   where c.household_id = '20000000-0000-0000-0000-000000000000'
     and not exists (select 1 from b_before b
       where b.canonical_name = c.canonical_name and b.aliases = c.aliases and b.category = c.category
         and b.is_staple = c.is_staple and b.store_id is not distinct from c.store_id
         and b.purchase_unit is not distinct from c.purchase_unit
         and b.purchase_size is not distinct from c.purchase_size and b.created_at = c.created_at)),
  0,
  'a household with nothing to merge is unchanged'
);
select is(
  (select count(*)::int from public.ingredient_catalog where household_id = '20000000-0000-0000-0000-000000000000'),
  2,
  'and keeps its two entries'
);

-- Running it again has nothing left to do.
select is(public.merge_size_variant_catalog_entries(), 0, 'a second run merges nothing');

-- No size word is left at the front of any fixture name.
select is(
  (select count(*)::int from public.ingredient_catalog
   where household_id in ('10000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000')
     and public.catalog_plain_name(canonical_name) <> canonical_name),
  0,
  'no fixture entry is still a size variant'
);

-- The functions are not for the app.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com');
insert into public.household_members (household_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'owner');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.merge_size_variant_catalog_entries() $$, '42501', null, 'a member cannot run the merge');
select throws_ok($$ select public.catalog_plain_name('medium carrot') $$, '42501', null, 'or the word rule');
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.merge_size_variant_catalog_entries() $$, '42501', null, 'anon cannot either');
reset role;

select * from finish();
rollback;
