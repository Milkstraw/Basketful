-- A locked original blocked its own household, recipe, or author from being
-- deleted: foreign-key cascades run as the table owner, not service_role, so
-- reject_locked_version refused them too. Those two cascades are now let
-- through; every other change to a locked original is still refused.
--   * delete, once its recipe is gone (recipe or household deleted);
--   * update that only clears created_by or based_on_version_id (their
--     on delete set null when a user or a version goes).
create or replace function public.reject_locked_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not old.is_locked or current_user = 'service_role' then
    return coalesce(new, old);
  end if;

  if tg_op = 'DELETE'
     and not exists (select 1 from public.recipes r where r.id = old.recipe_id) then
    return old;
  end if;

  if tg_op = 'UPDATE'
     and (new.created_by is null or new.created_by is not distinct from old.created_by)
     and (new.based_on_version_id is null
          or new.based_on_version_id is not distinct from old.based_on_version_id)
     and to_jsonb(new) - array['created_by', 'based_on_version_id', 'updated_at']
         = to_jsonb(old) - array['created_by', 'based_on_version_id', 'updated_at'] then
    return new;
  end if;

  raise exception 'recipe version % is locked', old.id using errcode = 'P0001';
end;
$$;
