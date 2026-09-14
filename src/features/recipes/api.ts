import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TagDef } from '@/features/tagging/detect';
import type { TagRow } from '@/features/tagging/selection';
import { buildAliasIndex } from '@/lib/ingredients/normalize';
import type { Step } from '@/lib/instructions';
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database';

// Global and household tags the caller can see (RLS filters to those).
export function useTagVocabulary() {
  return useQuery({
    queryKey: ['tags'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<TagDef[]> => {
      const { data, error } = await supabase
        .from('tags')
        .select('id, family, slug, label, synonyms')
        .order('label');
      if (error) throw error;
      return data as TagDef[];
    },
  });
}

export function useAliasIndex() {
  return useQuery({
    queryKey: ['ingredient_catalog', 'aliases'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ingredient_catalog')
        .select('canonical_name, aliases');
      if (error) throw error;
      return buildAliasIndex(data);
    },
  });
}

export interface IngredientRow {
  position: number;
  section: string | null;
  raw_text: string;
  quantity: number | null;
  quantity_max: number | null;
  unit: string | null;
  name: string;
  prep_note: string | null;
  is_optional: boolean;
}

export interface NewRecipe {
  householdId: string;
  title: string;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  instructions: Step[];
  notes: string | null;
  ingredients: IngredientRow[];
  tags: TagRow[];
  /** Set for an imported recipe: source_url, snapshot, and the rest (spec 3). */
  importFields?: ImportFields;
}

export interface ImportFields {
  source_url: string;
  source_url_normalized: string | null;
  source_domain: string | null;
  image_source_url: string | null;
  import_snapshot: Json;
  imported_at: string;
}

/** save_recipe_version's p_version from form values. */
export function versionPayload(recipe: Omit<NewRecipe, 'householdId' | 'importFields'>) {
  return {
    title: recipe.title,
    servings: recipe.servings,
    prep_minutes: recipe.prepMinutes,
    cook_minutes: recipe.cookMinutes,
    instructions: recipe.instructions as unknown as Json,
    notes: recipe.notes,
  };
}

// One RPC call: recipe, original version, ingredients, and tags together.
export function useCreateRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (recipe: NewRecipe) => {
      const { data, error } = await supabase.rpc('save_recipe_version', {
        p_kind: 'original',
        p_household_id: recipe.householdId,
        p_version: versionPayload(recipe),
        ...(recipe.importFields ? { p_recipe: recipe.importFields as unknown as Json } : {}),
        p_ingredients: recipe.ingredients as unknown as Json,
        p_tags: recipe.tags as unknown as Json,
      });
      if (error) throw error;
      return data[0]!;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recipes'] }),
  });
}
