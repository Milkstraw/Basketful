// #84: every active recipe of the household with its versions and ingredients,
// for the Recipes to check list. RLS limits the rows to the household; curated
// Basketful recipes (no household) and archived ones are left out.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { RecipeWithVersions } from './recipesToCheck';

export function useRecipesForCheck(householdId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['recipes-to-check', householdId],
    meta: { errorCode: 'E1717' },
    enabled: !!householdId && enabled,
    // Not kept once Settings is left: a recipe fixed from this list must not
    // still be on it when the section is opened again.
    gcTime: 0,
    queryFn: async (): Promise<RecipeWithVersions[]> => {
      const { data, error } = await supabase
        .from('recipes')
        .select(
          `id, versions:recipe_versions(id, kind, scope, scope_user_id, title, instructions,
             is_locked, ingredients:recipe_ingredients(position, name, raw_text))`,
        )
        .eq('household_id', householdId!)
        .eq('is_archived', false);
      if (error) throw error;
      return data as unknown as RecipeWithVersions[];
    },
  });
}
