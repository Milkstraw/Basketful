-- P0-08: weekly plans and the grocery list snapshot (spec 3, 4.5, 4.7, 4.8),
-- plus the private recipe-images bucket with household-prefix RLS (4.4a).

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  week_start date not null,
  status text not null default 'planning' check (status in ('planning', 'shopping', 'done')),
  notes text,
  generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, week_start)
);

create table public.plan_days (
  plan_id uuid not null references public.plans (id) on delete cascade,
  day smallint not null check (day between 0 and 6),
  has_meal boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (plan_id, day)
);

-- version_id falls back to the original for display when a variant is deleted (4.6).
create table public.plan_recipes (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  version_id uuid references public.recipe_versions (id) on delete set null,
  servings_multiplier numeric not null default 1 check (servings_multiplier > 0),
  day smallint check (day between 0 and 6),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plan_recipes_plan_id_idx on public.plan_recipes (plan_id);
create index plan_recipes_recipe_id_idx on public.plan_recipes (recipe_id);
create index plan_recipes_version_id_idx on public.plan_recipes (version_id);

-- The grocery list. A snapshot: nothing here joins back to recipes at read time.
create table public.plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete cascade,
  store_id uuid references public.stores (id) on delete set null,
  name text not null,
  quantity numeric,
  quantity_display text,
  unit text,
  purchase_display text,
  category text not null default 'Other',
  is_checked boolean not null default false,
  is_skipped boolean not null default false,
  is_manual boolean not null default false,
  is_staple boolean not null default false,
  is_optional boolean not null default false,
  sources jsonb not null default '[]'::jsonb,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index plan_items_plan_id_idx on public.plan_items (plan_id);
create index plan_items_store_id_idx on public.plan_items (store_id);

create trigger plans_updated_at before update on public.plans
  for each row execute function public.set_updated_at();
create trigger plan_days_updated_at before update on public.plan_days
  for each row execute function public.set_updated_at();
create trigger plan_recipes_updated_at before update on public.plan_recipes
  for each row execute function public.set_updated_at();
create trigger plan_items_updated_at before update on public.plan_items
  for each row execute function public.set_updated_at();

-- 4.5: seven day rows exist from the moment a plan does.
create or replace function public.create_plan_days()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  insert into public.plan_days (plan_id, day)
  select new.id, d from generate_series(0, 6) as d;
  return new;
end;
$$;
create trigger plans_create_days after insert on public.plans
  for each row execute function public.create_plan_days();

-- 4.8: shopping mode subscribes to plan_items. Without this line nothing
-- arrives and no error is raised. Full replica identity so delete and update
-- events carry the whole old row for the optimistic-sync bookkeeping.
alter publication supabase_realtime add table public.plan_items;
alter table public.plan_items replica identity full;

create or replace function public.plan_visible(plan_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.plans p where p.id = $1);
$$;

alter table public.plans enable row level security;
alter table public.plan_days enable row level security;
alter table public.plan_recipes enable row level security;
alter table public.plan_items enable row level security;

create policy plans_all on public.plans for all to authenticated
  using ((select public.is_household_member(household_id)))
  with check ((select public.is_household_member(household_id)));
create policy plan_days_all on public.plan_days for all to authenticated
  using (public.plan_visible(plan_id))
  with check (public.plan_visible(plan_id));
create policy plan_recipes_all on public.plan_recipes for all to authenticated
  using (public.plan_visible(plan_id))
  with check (public.plan_visible(plan_id));
create policy plan_items_all on public.plan_items for all to authenticated
  using (public.plan_visible(plan_id))
  with check (public.plan_visible(plan_id));

-- Storage: private bucket, objects at <household_id>/<recipe_id>.<ext>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-images', 'recipe-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

-- First path segment as a uuid, or null when the path is not shaped that way,
-- so a bad path is denied instead of raising a cast error.
create or replace function public.storage_path_household(name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when split_part($1, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part($1, '/', 1)::uuid
  end;
$$;

create policy recipe_images_select on storage.objects for select to authenticated
  using (bucket_id = 'recipe-images'
    and (select public.is_household_member(public.storage_path_household(name))));
create policy recipe_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-images'
    and (select public.is_household_member(public.storage_path_household(name))));
create policy recipe_images_update on storage.objects for update to authenticated
  using (bucket_id = 'recipe-images'
    and (select public.is_household_member(public.storage_path_household(name))))
  with check (bucket_id = 'recipe-images'
    and (select public.is_household_member(public.storage_path_household(name))));
create policy recipe_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'recipe-images'
    and (select public.is_household_member(public.storage_path_household(name))));
