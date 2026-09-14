-- P0-06: households, members, user settings, stores, updated_at trigger,
-- and the RLS helper every later household table reuses. Spec section 3.

-- updated_at is trigger-maintained on every table that has the column.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  default_servings numeric not null default 4 check (default_servings > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  unique (household_id, user_id)
);
-- The RLS helper looks up by user; the unique index above covers the household side.
create index household_members_user_id_idx on public.household_members (user_id);

create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  week_start_dow smallint not null default 0 check (week_start_dow between 0 and 6),
  unit_system text not null default 'us' check (unit_system in ('us', 'metric')),
  edit_scope text not null default 'household' check (edit_scope in ('household', 'user')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Spec 4.8: aisle order defaults to the twelve design-section aisles.
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null,
  position integer not null default 0,
  aisle_order text[] not null default array[
    'Produce', 'Meat & Seafood', 'Dairy & Eggs', 'Bakery', 'Deli', 'Frozen',
    'Pantry', 'Canned', 'Spices', 'Beverages', 'Household', 'Other'
  ],
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index stores_household_id_idx on public.stores (household_id);
-- ponytail: at most one default per household is enforced here; "exactly one"
-- is kept by the store RPCs in phase 2 (delete/reassign default together).
create unique index stores_one_default_idx on public.stores (household_id) where is_default;

create trigger households_updated_at before update on public.households
  for each row execute function public.set_updated_at();
create trigger user_settings_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();
create trigger stores_updated_at before update on public.stores
  for each row execute function public.set_updated_at();

-- RLS helper. security definer so it can read household_members without
-- recursing through that table's own policy; the caller's identity is fixed
-- inside via auth.uid(), so it cannot be used to probe another user's rows.
create or replace function public.is_household_member(household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = $1 and m.user_id = (select auth.uid())
  );
$$;
revoke execute on function public.is_household_member(uuid) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.user_settings enable row level security;
alter table public.stores enable row level security;

-- Households and memberships are created by migrations (seed, members), so
-- clients only read them; households may also rename / resize themselves.
create policy households_select on public.households for select to authenticated
  using ((select public.is_household_member(id)));
create policy households_update on public.households for update to authenticated
  using ((select public.is_household_member(id)))
  with check ((select public.is_household_member(id)));

create policy household_members_select on public.household_members for select to authenticated
  using ((select public.is_household_member(household_id)));

create policy user_settings_all on public.user_settings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy stores_all on public.stores for all to authenticated
  using ((select public.is_household_member(household_id)))
  with check ((select public.is_household_member(household_id)));
