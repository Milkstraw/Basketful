-- P1-11: an imported recipe's original is created locked (spec 4.6), and
-- save_recipe_version inserts its ingredients in the same call. The insert
-- policy only allowed editable (unlocked) versions, so every import with
-- ingredients failed RLS. Also allow the version's author to insert while the
-- version is being created: created_at equals now(), the start of the current
-- transaction, only inside the transaction that inserted the row. Later
-- writes to a locked original's ingredients stay blocked.

create or replace function public.version_being_created(version_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.recipe_versions v
    where v.id = $1
      and v.created_by = (select auth.uid())
      and v.created_at = now()
  );
$$;

drop policy recipe_ingredients_insert on public.recipe_ingredients;
create policy recipe_ingredients_insert on public.recipe_ingredients for insert to authenticated
  with check (public.version_editable(version_id) or public.version_being_created(version_id));
