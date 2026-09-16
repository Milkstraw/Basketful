-- P3-10: email sign-up, owner approval, and self-serve households (spec 5).
--
-- Sign-ups (email or Google) stay open, but every new account starts pending
-- in account_approvals. The owner approves one by setting approved_at in the
-- Supabase Table Editor. Only an approved account with no household may call
-- create_household; without a household, RLS already hides every table.

create table public.account_approvals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.account_approvals enable row level security;
-- Clients read their own row to show "waiting for approval". There is no
-- write policy: rows come from the trigger below, approval from the owner.
create policy account_approvals_select_own on public.account_approvals for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.add_pending_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.account_approvals (user_id, email)
  values (new.id, new.email)
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke execute on function public.add_pending_approval() from public, anon, authenticated;

create trigger add_pending_approval
  after insert on auth.users
  for each row execute function public.add_pending_approval();

-- Accounts that already exist: household members are approved, anyone else
-- (a stray Google sign-up) waits like a new account would.
insert into public.account_approvals (user_id, email, approved_at)
select u.id, u.email,
  case when exists (select 1 from public.household_members m where m.user_id = u.id) then now() end
from auth.users u
on conflict (user_id) do nothing;

-- The starter data a new household needs: one default store and the 0004
-- catalog. Tags and curated recipes are global already. Copied from 0004
-- rather than from an existing household so nobody's edits leak across.
create or replace function public.seed_household(p_household_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.stores (household_id, name, position, is_default)
  values (p_household_id, 'Grocery store', 0, true);

  insert into public.ingredient_catalog (household_id, canonical_name, aliases, category, is_staple, purchase_unit, purchase_size)
  select p_household_id, c.canonical_name, c.aliases::text[], c.category, c.is_staple, c.purchase_unit, c.purchase_size
  from (values
    ('salt', '{"kosher salt","sea salt","table salt"}', 'Spices', true, null, null),
    ('black pepper', '{"pepper","ground black pepper","freshly ground black pepper"}', 'Spices', true, null, null),
    ('olive oil', '{"extra virgin olive oil","extra-virgin olive oil","evoo"}', 'Pantry', true, null, null),
    ('vegetable oil', '{"canola oil","neutral oil","cooking oil"}', 'Pantry', true, null, null),
    ('all-purpose flour', '{"flour","ap flour","plain flour"}', 'Pantry', true, 'lb', 5),
    ('sugar', '{"granulated sugar","white sugar"}', 'Pantry', true, 'lb', 4),
    ('brown sugar', '{"light brown sugar","dark brown sugar"}', 'Pantry', true, null, null),
    ('baking soda', '{"bicarbonate of soda"}', 'Pantry', true, null, null),
    ('baking powder', '{}', 'Pantry', true, null, null),
    ('vanilla extract', '{"vanilla"}', 'Pantry', true, null, null),
    ('soy sauce', '{"shoyu","tamari"}', 'Pantry', true, null, null),
    ('garlic powder', '{}', 'Spices', true, null, null),
    ('onion powder', '{}', 'Spices', true, null, null),
    ('paprika', '{"smoked paprika","sweet paprika"}', 'Spices', true, null, null),
    ('cumin', '{"ground cumin"}', 'Spices', true, null, null),
    ('chili powder', '{}', 'Spices', true, null, null),
    ('oregano', '{"dried oregano"}', 'Spices', true, null, null),
    ('cinnamon', '{"ground cinnamon"}', 'Spices', true, null, null),
    ('red pepper flakes', '{"crushed red pepper","chili flakes"}', 'Spices', true, null, null),
    ('honey', '{}', 'Pantry', true, null, null),
    ('milk', '{"whole milk","2% milk","skim milk"}', 'Dairy & Eggs', false, 'gallon', 0.5),
    ('egg', '{"eggs","large egg","large eggs"}', 'Dairy & Eggs', false, 'dozen', 12),
    ('butter', '{"unsalted butter","salted butter"}', 'Dairy & Eggs', false, 'lb', 1),
    ('heavy cream', '{"heavy whipping cream","whipping cream"}', 'Dairy & Eggs', false, 'pint', 1),
    ('sour cream', '{}', 'Dairy & Eggs', false, null, null),
    ('parmesan', '{"parmesan cheese","parmigiano-reggiano","parmigiano reggiano","grated parmesan"}', 'Dairy & Eggs', false, null, null),
    ('cheddar', '{"cheddar cheese","sharp cheddar","shredded cheddar"}', 'Dairy & Eggs', false, null, null),
    ('mozzarella', '{"mozzarella cheese","shredded mozzarella"}', 'Dairy & Eggs', false, null, null),
    ('green onion', '{"scallion","scallions","spring onion","spring onions"}', 'Produce', false, null, null),
    ('cilantro', '{"fresh cilantro","coriander leaves"}', 'Produce', false, null, null),
    ('bell pepper', '{"capsicum","red bell pepper","green bell pepper","yellow bell pepper"}', 'Produce', false, null, null),
    ('yellow onion', '{"onion","onions"}', 'Produce', false, null, null),
    ('garlic', '{"garlic clove","garlic cloves","clove garlic","cloves garlic"}', 'Produce', false, null, null),
    ('zucchini', '{"courgette"}', 'Produce', false, null, null),
    ('eggplant', '{"aubergine"}', 'Produce', false, null, null),
    ('lime', '{"limes","lime juice"}', 'Produce', false, null, null),
    ('lemon', '{"lemons","lemon juice"}', 'Produce', false, null, null),
    ('ground beef', '{"minced beef","hamburger","lean ground beef"}', 'Meat & Seafood', false, 'lb', 1),
    ('chicken breast', '{"boneless skinless chicken breast","chicken breasts","boneless chicken breast"}', 'Meat & Seafood', false, 'lb', 1),
    ('chicken thigh', '{"boneless skinless chicken thighs","chicken thighs"}', 'Meat & Seafood', false, 'lb', 1),
    ('chickpeas', '{"garbanzo beans","chick peas"}', 'Canned', false, 'can', 1),
    ('black beans', '{}', 'Canned', false, 'can', 1),
    ('diced tomatoes', '{"canned tomatoes","canned diced tomatoes"}', 'Canned', false, 'can', 1),
    ('chicken broth', '{"chicken stock","chicken bouillon"}', 'Canned', false, 'quart', 1),
    ('confectioners sugar', '{"powdered sugar","icing sugar"}', 'Pantry', false, null, null),
    ('rice', '{"white rice","long grain rice","jasmine rice"}', 'Pantry', false, null, null),
    ('tortillas', '{"flour tortillas","corn tortillas","tortilla"}', 'Bakery', false, null, null)
  ) as c (canonical_name, aliases, category, is_staple, purchase_unit, purchase_size);
$$;
revoke execute on function public.seed_household(uuid) from public, anon, authenticated;

create or replace function public.create_household(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_approved_at timestamptz;
  v_household_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- for update: two concurrent calls from one account queue here, so the
  -- membership check below cannot let both through.
  select approved_at into v_approved_at
  from public.account_approvals where user_id = v_uid
  for update;
  if v_approved_at is null then
    raise exception 'account is not approved' using errcode = '42501';
  end if;

  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'already in a household' using errcode = 'BF409';
  end if;

  insert into public.households (name)
  values (coalesce(nullif(btrim(p_name), ''), 'Home'))
  returning id into v_household_id;
  insert into public.household_members (household_id, user_id, role)
  values (v_household_id, v_uid, 'owner');
  perform public.seed_household(v_household_id);
  return v_household_id;
end;
$$;
revoke execute on function public.create_household(text) from public, anon;
grant execute on function public.create_household(text) to authenticated;
