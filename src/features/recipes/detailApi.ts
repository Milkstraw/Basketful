// Recipe detail data (spec 4.3, 4.6): the recipe with its versions and tags,
// the viewed version's ingredients, the user's view preference, and the
// detail screen's writes.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { detectTags, reconcileTags, type TagDef } from '@/features/tagging/detect';
import { structuredFromSnapshot } from '@/features/tagging/snapshot';
import type { Step } from '@/lib/instructions';
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database';
import type { IngredientRow } from './api';
import type { VersionRef } from './versions';

export interface DetailVersion extends VersionRef {
  title: string;
  servings: number | null;
  prep_minutes: number | null;
  cook_minutes: number | null;
  instructions: Step[];
  notes: string | null;
  is_locked: boolean;
}

export interface DetailTag {
  tag_id: string;
  source: 'auto' | 'user';
  is_suppressed: boolean;
  tag: Pick<TagDef, 'id' | 'family' | 'slug' | 'label'>;
}

export interface RecipeDetail {
  id: string;
  household_id: string;
  source_url: string | null;
  source_domain: string | null;
  image_path: string | null;
  image_source_url: string | null;
  import_snapshot: Json | null;
  is_archived: boolean;
  cooked_count: number;
  last_cooked_at: string | null;
  versions: DetailVersion[];
  tags: DetailTag[];
}

export const recipeKey = (id: string) => ['recipes', id] as const;

export function useRecipe(id: string) {
  return useQuery({
    queryKey: recipeKey(id),
    queryFn: async (): Promise<RecipeDetail | null> => {
      const { data, error } = await supabase
        .from('recipes')
        .select(
          `id, household_id, source_url, source_domain, image_path, image_source_url,
           import_snapshot, is_archived, cooked_count, last_cooked_at,
           versions:recipe_versions(id, kind, scope, scope_user_id, title, servings,
             prep_minutes, cook_minutes, instructions, notes, is_locked),
           tags:recipe_tags(tag_id, source, is_suppressed, tag:tags(id, family, slug, label))`,
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as RecipeDetail | null;
    },
  });
}

export function useIngredients(versionId: string | undefined) {
  return useQuery({
    queryKey: ['recipe_ingredients', versionId],
    enabled: !!versionId,
    queryFn: async (): Promise<IngredientRow[]> => {
      const { data, error } = await supabase
        .from('recipe_ingredients')
        .select(
          'position, section, raw_text, quantity, quantity_max, unit, name, prep_note, is_optional',
        )
        .eq('version_id', versionId!)
        .order('position');
      if (error) throw error;
      return data;
    },
  });
}

/** The saved version choice for this user (RLS limits rows to the caller). */
export function useViewPref(recipeId: string) {
  return useQuery({
    queryKey: ['recipe_view_prefs', recipeId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipe_view_prefs')
        .select('version_id')
        .eq('recipe_id', recipeId)
        .maybeSingle();
      if (error) throw error;
      return data?.version_id ?? null;
    },
  });
}

/** Household default servings and the user's week start, for the stepper and Add to this week. */
export function usePlanDefaults(householdId: string | undefined) {
  return useQuery({
    queryKey: ['plan-defaults', householdId],
    enabled: !!householdId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [household, settings] = await Promise.all([
        supabase.from('households').select('default_servings').eq('id', householdId!).single(),
        supabase.from('user_settings').select('week_start_dow').maybeSingle(),
      ]);
      if (household.error) throw household.error;
      if (settings.error) throw settings.error;
      return {
        defaultServings: Number(household.data.default_servings) || 4,
        weekStartDow: settings.data?.week_start_dow ?? 0,
      };
    },
  });
}

export function useSetViewPref(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, versionId }: { userId: string; versionId: string }) => {
      const { error } = await supabase
        .from('recipe_view_prefs')
        .upsert(
          { user_id: userId, recipe_id: recipeId, version_id: versionId },
          { onConflict: 'user_id,recipe_id' },
        );
      if (error) throw error;
      return versionId;
    },
    onMutate: ({ versionId }) => {
      queryClient.setQueryData(['recipe_view_prefs', recipeId], versionId);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['recipe_view_prefs', recipeId] }),
  });
}

export function useSetArchived(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (archived: boolean) => {
      const { error } = await supabase
        .from('recipes')
        .update({ is_archived: archived })
        .eq('id', recipeId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recipes'] }),
  });
}

/**
 * Re-detect tags on the viewed version (spec 4.2, 4.6): adds newly detected
 * tags and drops auto tags no longer detected. User tags and suppressed rows
 * are never touched, so a tag the user removed is not re-added.
 */
export function useRedetectTags(recipe: RecipeDetail | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      version,
      ingredientNames,
      vocabulary,
    }: {
      version: DetailVersion;
      ingredientNames: string[];
      vocabulary: TagDef[];
    }) => {
      if (!recipe) throw new Error('Recipe not loaded');
      const detected = detectTags(
        {
          title: version.title,
          ingredientNames,
          ...structuredFromSnapshot(recipe.import_snapshot),
        },
        vocabulary,
      );
      const change = reconcileTags(recipe.tags, detected);
      // ponytail: two statements on one table, not one transaction; a failed
      // delete leaves stale auto tags that the next re-detect clears.
      if (change.insert.length) {
        const { error } = await supabase.from('recipe_tags').upsert(
          change.insert.map((tag_id) => ({
            recipe_id: recipe.id,
            tag_id,
            source: 'auto',
            is_suppressed: false,
          })),
          { onConflict: 'recipe_id,tag_id', ignoreDuplicates: true },
        );
        if (error) throw error;
      }
      if (change.delete.length) {
        const { error } = await supabase
          .from('recipe_tags')
          .delete()
          .eq('recipe_id', recipe.id)
          .in('tag_id', change.delete);
        if (error) throw error;
      }
      return change;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: recipeKey(recipe!.id) }),
  });
}

export function useAddToWeek() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: {
      recipeId: string;
      versionId: string;
      weekStart: string;
      multiplier: number;
    }) => {
      const { data, error } = await supabase.rpc('add_recipe_to_week', {
        p_recipe_id: args.recipeId,
        p_version_id: args.versionId,
        p_week_start: args.weekStart,
        p_servings_multiplier: args.multiplier,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['plans'] }),
  });
}
