-- P1-14: the library's server-side search and card tints.
--
-- Search (spec 4.1): recipes.search_text and its GIN index came with 0002,
-- but nothing filled them. recipe_search_text builds the document from every
-- version's title, notes, and ingredient names, the recipe's tag labels, and
-- its source domain; triggers on the tables that feed it keep it current.
-- 'simple' config: no stemming, so prefix queries ("tomat:*") behave.
--
-- Tint (spec 12): each recipe card takes one of six palette colours, assigned
-- round-robin per household on insert.

alter table public.recipes
  add column tint smallint not null default 0 check (tint between 0 and 5);

create or replace function public.recipe_search_text(p_recipe_id uuid)
returns tsvector
language sql
stable
security definer
set search_path = ''
as $$
  -- Definer: the document covers every version, including ones the saving
  -- user cannot see (a partner's personal variant), so it is the same for all.
  select to_tsvector('simple', concat_ws(' ',
    (select string_agg(concat_ws(' ', v.title, v.notes), ' ')
       from public.recipe_versions v where v.recipe_id = p_recipe_id),
    (select string_agg(i.name, ' ')
       from public.recipe_ingredients i
       join public.recipe_versions v on v.id = i.version_id
      where v.recipe_id = p_recipe_id),
    (select string_agg(t.label, ' ')
       from public.recipe_tags rt join public.tags t on t.id = rt.tag_id
      where rt.recipe_id = p_recipe_id and not rt.is_suppressed),
    (select r.source_domain from public.recipes r where r.id = p_recipe_id)
  ));
$$;
revoke execute on function public.recipe_search_text(uuid) from public, anon;
grant execute on function public.recipe_search_text(uuid) to authenticated, service_role;

create or replace function public.refresh_recipe_search_text()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipe_id uuid;
begin
  if tg_table_name = 'recipe_ingredients' then
    select v.recipe_id into v_recipe_id from public.recipe_versions v
    where v.id = coalesce(new.version_id, old.version_id);
  elsif tg_table_name = 'recipes' then
    v_recipe_id := new.id;
  else
    v_recipe_id := coalesce(new.recipe_id, old.recipe_id);
  end if;
  -- Gone already (a cascade delete): nothing to refresh.
  if v_recipe_id is not null then
    update public.recipes r set search_text = public.recipe_search_text(v_recipe_id)
    where r.id = v_recipe_id;
  end if;
  return null;
end;
$$;

-- ponytail: row-level, so a save that replaces n ingredients rebuilds the
-- document n times. Fine for a household library; switch to statement-level
-- triggers with transition tables if saves ever feel slow.
create trigger recipe_versions_search after insert or update or delete on public.recipe_versions
  for each row execute function public.refresh_recipe_search_text();
create trigger recipe_ingredients_search after insert or update or delete on public.recipe_ingredients
  for each row execute function public.refresh_recipe_search_text();
create trigger recipe_tags_search after insert or update or delete on public.recipe_tags
  for each row execute function public.refresh_recipe_search_text();
create trigger recipes_search after update of source_domain on public.recipes
  for each row execute function public.refresh_recipe_search_text();

-- The refresh writes recipes; that alone must not move "Recently updated".
create or replace function public.set_recipe_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - 'search_text' - 'updated_at') is distinct from
     (to_jsonb(old) - 'search_text' - 'updated_at') then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
drop trigger recipes_updated_at on public.recipes;
create trigger recipes_updated_at before update on public.recipes
  for each row execute function public.set_recipe_updated_at();

create or replace function public.assign_recipe_tint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.tint := (select count(*) from public.recipes r where r.household_id = new.household_id) % 6;
  return new;
end;
$$;
create trigger recipes_tint before insert on public.recipes
  for each row execute function public.assign_recipe_tint();

-- Backfill: tints in creation order, then every document.
update public.recipes r set tint = n.tint
from (
  select id, ((row_number() over (partition by household_id order by created_at, id)) - 1) % 6 as tint
  from public.recipes
) n
where n.id = r.id;
update public.recipes r set search_text = public.recipe_search_text(r.id);
