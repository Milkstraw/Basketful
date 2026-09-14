-- One Vegetarian tag. The seed (0004) had it twice: protein 'vegetarian' and
-- diet 'vegetarian-diet', both labelled Vegetarian, so a meatless recipe
-- showed it twice and the picker listed it twice. The owner chose to merge.
-- It lives in Diet: it is detected by the absence of meat like the other
-- diet tags, and filters as a constraint (AND). The slug 'vegetarian' stays,
-- so recipe_tags pointing at the protein tag need no change.

do $$
declare
  v_keep uuid := (select id from public.tags where household_id is null and slug = 'vegetarian');
  v_drop uuid := (select id from public.tags where household_id is null and slug = 'vegetarian-diet');
begin
  if v_keep is null or v_drop is null then
    return;
  end if;

  -- A recipe with both rows keeps one: a user choice on either wins, and it
  -- stays suppressed only if both were suppressed.
  update public.recipe_tags k set
    source = case when k.source = 'user' or d.source = 'user' then 'user' else 'auto' end,
    is_suppressed = k.is_suppressed and d.is_suppressed
  from public.recipe_tags d
  where k.tag_id = v_keep and d.tag_id = v_drop and d.recipe_id = k.recipe_id;
  delete from public.recipe_tags d
  where d.tag_id = v_drop
    and exists (select 1 from public.recipe_tags k where k.tag_id = v_keep and k.recipe_id = d.recipe_id);
  -- The rest move over.
  update public.recipe_tags set tag_id = v_keep where tag_id = v_drop;

  delete from public.tags where id = v_drop;
  update public.tags set family = 'diet', synonyms = '{"vegetarian","meatless","veggie"}'
  where id = v_keep;
end;
$$;
