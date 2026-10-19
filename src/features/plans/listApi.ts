// P2-06: build the grocery list for a plan (spec 4.7). Loads the plan's
// cards with their ingredient lines, the catalog, and the default store;
// merge.ts computes the rows; generate_plan_items writes them atomically.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { mergeIngredients } from '@/lib/ingredients/merge';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database';
import { planLines, type ListRecipe } from './plan';

async function loadPlan(planId: string) {
  const { data, error } = await supabase
    .from('plans')
    .select('household_id, generated_at')
    .eq('id', planId)
    .single();
  if (error) throw error;
  return data;
}

export async function generateList(planId: string, householdId?: string): Promise<void> {
  const household = householdId ?? (await loadPlan(planId)).household_id;
  const [recipes, catalog, store] = await Promise.all([
    supabase
      .from('plan_recipes')
      .select(
        `recipe_id, version_id, servings_multiplier, day, position, ingredients_bought,
         recipe:recipes(versions:recipe_versions(id, kind, scope, scope_user_id, title,
           ingredients:recipe_ingredients(position, raw_text, quantity, quantity_max, unit, name, is_optional)))`,
      )
      .eq('plan_id', planId),
    supabase
      .from('ingredient_catalog')
      .select(
        'canonical_name, aliases, category, is_staple, is_liquid, store_id, purchase_unit, purchase_size',
      )
      .eq('household_id', household),
    supabase
      .from('stores')
      .select('id')
      .eq('household_id', household)
      .eq('is_default', true)
      .single(),
  ]);
  if (recipes.error) throw recipes.error;
  if (catalog.error) throw catalog.error;
  if (store.error) throw store.error;

  const items = mergeIngredients(
    planLines(recipes.data as unknown as ListRecipe[]),
    catalog.data,
    store.data.id,
  );
  const { error } = await supabase.rpc('generate_plan_items', {
    p_plan_id: planId,
    p_items: items as unknown as Json,
  });
  if (error) throw error;
}

/**
 * 4.7 "Runs automatically when a recipe is added, removed, re-scaled, or its
 * version changed", once a list exists. Called after those writes succeed; a
 * failure is reported but does not undo the plan change.
 */
export async function regenerateIfGenerated(planId: string): Promise<void> {
  try {
    const plan = await loadPlan(planId);
    if (plan.generated_at) await generateList(planId, plan.household_id);
  } catch (error) {
    reportError(error, { action: 'regenerate list' });
  }
}

export function useGenerateList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (planId: string) => generateList(planId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['plans'] }),
  });
}
