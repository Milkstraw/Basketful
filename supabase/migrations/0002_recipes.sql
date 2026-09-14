-- P0-07: recipes, versions, ingredients, view prefs, tags, and the ingredient
-- catalog. Spec sections 3, 4.2, 4.6. search_text is refreshed by P1-11's
-- triggers; only the column and index live here.

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  source_url text,
  source_url_normalized text,
  source_domain text,
  image_path text,
  image_source_url text,
  import_snapshot jsonb,
  imported_at timestamptz,
  is_favorite boolean not null default false,
  is_archived boolean not null default false,
  rating text check (rating in ('up', 'down')),
  created_by uuid references auth.users (id) on delete set null,
  cooked_count integer not null default 0,
  last_cooked_at timestamptz,
  search_text tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_household_id_idx on public.recipes (household_id);
create unique index recipes_source_url_idx on public.recipes (household_id, source_url_normalized);
create index recipes_search_text_idx on public.recipes using gin (search_text);

create table public.recipe_versions (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  kind text not null check (kind in ('original', 'variant')),
  scope text not null default 'household' check (scope in ('household', 'user')),
  scope_user_id uuid references auth.users (id) on delete cascade,
  title text not null,
  servings numeric check (servings > 0),
  prep_minutes integer check (prep_minutes >= 0),
  cook_minutes integer check (cook_minutes >= 0),
  instructions jsonb not null default '[]'::jsonb,
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  based_on_version_id uuid references public.recipe_versions (id) on delete set null,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'user') = (scope_user_id is not null))
);
create index recipe_versions_recipe_id_idx on public.recipe_versions (recipe_id);
create unique index recipe_versions_one_original_idx on public.recipe_versions (recipe_id)
  where kind = 'original';
-- NULLS NOT DISTINCT: the household variant has a null scope_user_id and must
-- still be unique per recipe.
create unique index recipe_versions_one_variant_idx on public.recipe_versions (recipe_id, scope, scope_user_id)
  nulls not distinct where kind = 'variant';

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.recipe_versions (id) on delete cascade,
  position integer not null,
  section text,
  raw_text text not null,
  quantity numeric,
  quantity_max numeric,
  unit text,
  name text not null,
  prep_note text,
  is_optional boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipe_ingredients_version_id_idx on public.recipe_ingredients (version_id);

create table public.recipe_view_prefs (
  user_id uuid not null references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  version_id uuid not null references public.recipe_versions (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);
create index recipe_view_prefs_version_id_idx on public.recipe_view_prefs (version_id);

-- household_id null = global seed vocabulary (4.2).
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households (id) on delete cascade,
  family text not null check (family in ('cuisine', 'dish_type', 'protein', 'diet', 'other')),
  slug text not null,
  label text not null,
  synonyms text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tags_slug_idx on public.tags (household_id, slug) nulls not distinct;

create table public.recipe_tags (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  source text not null check (source in ('auto', 'user')),
  is_suppressed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (recipe_id, tag_id)
);
create index recipe_tags_tag_id_idx on public.recipe_tags (tag_id);

create table public.ingredient_catalog (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  canonical_name text not null,
  aliases text[] not null default '{}',
  category text not null default 'Other',
  is_staple boolean not null default false,
  store_id uuid references public.stores (id) on delete set null,
  purchase_unit text,
  purchase_size numeric check (purchase_size > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, canonical_name)
);
create index ingredient_catalog_store_id_idx on public.ingredient_catalog (store_id);

create trigger recipes_updated_at before update on public.recipes
  for each row execute function public.set_updated_at();
create trigger recipe_versions_updated_at before update on public.recipe_versions
  for each row execute function public.set_updated_at();
create trigger recipe_ingredients_updated_at before update on public.recipe_ingredients
  for each row execute function public.set_updated_at();
create trigger recipe_view_prefs_updated_at before update on public.recipe_view_prefs
  for each row execute function public.set_updated_at();
create trigger tags_updated_at before update on public.tags
  for each row execute function public.set_updated_at();
create trigger recipe_tags_updated_at before update on public.recipe_tags
  for each row execute function public.set_updated_at();
create trigger ingredient_catalog_updated_at before update on public.ingredient_catalog
  for each row execute function public.set_updated_at();

-- 4.6: a locked original cannot change or disappear through any role except
-- the re-import path, which runs as service_role.
create or replace function public.reject_locked_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.is_locked and current_user <> 'service_role' then
    raise exception 'recipe version % is locked', old.id using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger recipe_versions_locked before update or delete on public.recipe_versions
  for each row execute function public.reject_locked_version();

-- Visibility helpers. Both run as the caller, so the RLS of the tables they
-- read applies and the household check comes from recipes' own policy.
create or replace function public.recipe_visible(recipe_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.recipes r where r.id = $1);
$$;

-- A version can be edited when it is visible, unlocked, and either a shared
-- variant or an original written by the caller (4.6).
create or replace function public.version_editable(version_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.recipe_versions v
    where v.id = $1
      and not v.is_locked
      and (v.kind = 'variant' or v.created_by = (select auth.uid()))
  );
$$;

alter table public.recipes enable row level security;
alter table public.recipe_versions enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_view_prefs enable row level security;
alter table public.tags enable row level security;
alter table public.recipe_tags enable row level security;
alter table public.ingredient_catalog enable row level security;

create policy recipes_all on public.recipes for all to authenticated
  using ((select public.is_household_member(household_id)))
  with check ((select public.is_household_member(household_id)));

-- Original and household variants are visible to the household; a
-- user-scoped variant only to its user.
create policy recipe_versions_select on public.recipe_versions for select to authenticated
  using (public.recipe_visible(recipe_id)
    and (scope = 'household' or scope_user_id = (select auth.uid())));
create policy recipe_versions_insert on public.recipe_versions for insert to authenticated
  with check (public.recipe_visible(recipe_id)
    and (scope = 'household' or scope_user_id = (select auth.uid())));
create policy recipe_versions_update on public.recipe_versions for update to authenticated
  using (public.version_editable(id))
  with check (public.recipe_visible(recipe_id) and not is_locked
    and (scope = 'household' or scope_user_id = (select auth.uid())));
create policy recipe_versions_delete on public.recipe_versions for delete to authenticated
  using (public.version_editable(id));

create policy recipe_ingredients_select on public.recipe_ingredients for select to authenticated
  using (exists (select 1 from public.recipe_versions v where v.id = version_id));
create policy recipe_ingredients_insert on public.recipe_ingredients for insert to authenticated
  with check (public.version_editable(version_id));
create policy recipe_ingredients_update on public.recipe_ingredients for update to authenticated
  using (public.version_editable(version_id))
  with check (public.version_editable(version_id));
create policy recipe_ingredients_delete on public.recipe_ingredients for delete to authenticated
  using (public.version_editable(version_id));

create policy recipe_view_prefs_all on public.recipe_view_prefs for all to authenticated
  using (user_id = (select auth.uid()) and public.recipe_visible(recipe_id))
  with check (user_id = (select auth.uid()) and public.recipe_visible(recipe_id));

-- Global tags are readable by everyone signed in; households manage their
-- own custom tags in the 'other' family (4.1).
create policy tags_select on public.tags for select to authenticated
  using (household_id is null or (select public.is_household_member(household_id)));
create policy tags_insert on public.tags for insert to authenticated
  with check (family = 'other' and (select public.is_household_member(household_id)));
create policy tags_update on public.tags for update to authenticated
  using ((select public.is_household_member(household_id)))
  with check (family = 'other' and (select public.is_household_member(household_id)));
create policy tags_delete on public.tags for delete to authenticated
  using ((select public.is_household_member(household_id)));

create policy recipe_tags_all on public.recipe_tags for all to authenticated
  using (public.recipe_visible(recipe_id))
  with check (public.recipe_visible(recipe_id));

create policy ingredient_catalog_all on public.ingredient_catalog for all to authenticated
  using ((select public.is_household_member(household_id)))
  with check ((select public.is_household_member(household_id)));
