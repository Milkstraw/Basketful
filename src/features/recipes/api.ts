import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TagDef } from '@/features/tagging/detect';
import type { TagRow } from '@/features/tagging/selection';
import { cleanTagLabel, tagSlug } from '@/features/tagging/custom';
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
  /** Null for pasted text with no source link (#99): it saves like a hand-made recipe. */
  source_url: string | null;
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

/**
 * A household tag in the "Other" family (spec 4.1). If the household already
 * has that slug (a double tap, or the other person just made it), the
 * existing tag is returned instead.
 */
export function useCreateTag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ householdId, label }: { householdId: string; label: string }) => {
      const clean = cleanTagLabel(label);
      const slug = tagSlug(clean);
      if (!slug) throw new Error('A tag needs a letter or number');
      const inserted = await supabase
        .from('tags')
        .insert({ household_id: householdId, family: 'other', slug, label: clean })
        .select('id, family, slug, label, synonyms')
        .single();
      if (!inserted.error) return inserted.data as TagDef;
      if (inserted.error.code !== '23505') throw inserted.error;
      const existing = await supabase
        .from('tags')
        .select('id, family, slug, label, synonyms')
        .eq('household_id', householdId)
        .eq('slug', slug)
        .single();
      if (existing.error) throw existing.error;
      return existing.data as TagDef;
    },
    onSuccess: (tag) =>
      queryClient.setQueryData<TagDef[]>(['tags'], (old) =>
        old && !old.some((t) => t.id === tag.id)
          ? [...old, tag].sort((a, b) => a.label.localeCompare(b.label))
          : old,
      ),
  });
}
