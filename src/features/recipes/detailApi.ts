// Recipe detail data (spec 4.3, 4.6): the recipe with its versions and tags,
// the viewed version's ingredients, the user's view preference, and the
// detail screen's writes.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { regenerateIfGenerated } from '@/features/plans/listApi';
import { detectTags, reconcileTags, type TagDef } from '@/features/tagging/detect';
import { structuredFromSnapshot } from '@/features/tagging/snapshot';
import type { Step } from '@/lib/instructions';
import { supabase } from '@/lib/supabase';
import type { UnitSystem } from '@/lib/units';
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
  created_by: string | null;
  updated_at: string;
}

export interface DetailTag {
  tag_id: string;
  source: 'auto' | 'user';
  is_suppressed: boolean;
  tag: Pick<TagDef, 'id' | 'family' | 'slug' | 'label'>;
}

export interface RecipeDetail {
  id: string;
  /** null for a curated Basketful recipe: read-only, copied with useAddCuratedRecipe. */
  household_id: string | null;
  source_url: string | null;
  source_domain: string | null;
  image_path: string | null;
  image_source_url: string | null;
  import_snapshot: Json | null;
  is_archived: boolean;
  is_favorite: boolean;
  tint: number;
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
           import_snapshot, is_archived, is_favorite, tint, cooked_count, last_cooked_at,
           versions:recipe_versions(id, kind, scope, scope_user_id, title, servings,
             prep_minutes, cook_minutes, instructions, notes, is_locked, created_by, updated_at),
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
        supabase.from('user_settings').select('week_start_dow, unit_system').maybeSingle(),
      ]);
      if (household.error) throw household.error;
      if (settings.error) throw settings.error;
      return {
        defaultServings: Number(household.data.default_servings) || 4,
        weekStartDow: settings.data?.week_start_dow ?? 0,
        unitSystem: (settings.data?.unit_system ?? 'us') as UnitSystem,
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

/** Card colour (spec 12: assigned on create, editable). */
export function useSetTint(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (tint: number) => {
      const { error } = await supabase.from('recipes').update({ tint }).eq('id', recipeId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recipes'] }),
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
      /** Plan day (offset from week start); omitted means Unscheduled. */
      day?: number | null;
    }) => {
      const { data, error } = await supabase.rpc('add_recipe_to_week', {
        p_recipe_id: args.recipeId,
        p_version_id: args.versionId,
        p_week_start: args.weekStart,
        p_servings_multiplier: args.multiplier,
        ...(args.day != null ? { p_day: args.day } : {}),
      });
      if (error) throw error;
      const added = await supabase.from('plan_recipes').select('plan_id').eq('id', data).single();
      if (added.data) await regenerateIfGenerated(added.data.plan_id);
      // planId rides along so an Undo can remove the row without looking it up again.
      return { id: data, planId: added.data?.plan_id ?? null };
    },
    // refetchType 'all', not the default 'active': in picker mode (P2-03) the
    // plan screen is unmounted while this runs, so 'active' would only mark its
    // query stale. RecipeDetailPage then navigates straight back to the plan,
    // which would render the pre-add cache for a whole round trip - the add
    // looks like it did nothing. Refetching inactive queries too, and returning
    // the promise so the mutation awaits it, means the navigation lands on
    // fresh data. The other post-mutation navigations are already safe: new
    // recipe ids (NewRecipePage, ImportRecipePage, "Add to our library") have
    // nothing cached to go stale, and EditRecipePage keeps useRecipe mounted
    // across its save.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['plans'], refetchType: 'all' }),
  });
}

/**
 * "Add to our library" (P3-09): copies a curated Basketful recipe, with its
 * ingredients and tags, into the household in one RPC. Returns the copy's id.
 */
export function useAddCuratedRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: { recipeId: string; householdId: string }) => {
      const { data, error } = await supabase.rpc('add_curated_recipe', {
        p_recipe_id: args.recipeId,
        p_household_id: args.householdId,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recipes'] }),
  });
}

export interface SaveVersionArgs {
  kind: 'original' | 'variant';
  userId: string;
  /** The version the editor was opened from; a variant records it as based_on_version_id. */
  from: DetailVersion;
  /** updated_at of the version this save overwrites, if any: a newer one means someone saved first. */
  expectedUpdatedAt: string | null;
  values: {
    title: string;
    servings: number | null;
    prepMinutes: number | null;
    cookMinutes: number | null;
    instructions: Step[];
    notes: string | null;
    ingredients: IngredientRow[];
  };
  tags: { tag_id: string; source: 'auto' | 'user'; is_suppressed: boolean }[];
}

/** Error code save_recipe_version raises when the version changed since it was loaded. */
export const STALE_SAVE = 'BF409';

/**
 * "Update original" or "Save as our version" (spec 4.6): one RPC writes the
 * version, its ingredients, and the recipe's tags. The saved version then
 * becomes this user's view, so they land on what they just wrote.
 */
export function useSaveVersion(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      kind,
      userId,
      from,
      expectedUpdatedAt,
      values,
      tags,
    }: SaveVersionArgs) => {
      const { data, error } = await supabase.rpc('save_recipe_version', {
        p_kind: kind,
        p_recipe_id: recipeId,
        p_version: {
          title: values.title,
          servings: values.servings,
          prep_minutes: values.prepMinutes,
          cook_minutes: values.cookMinutes,
          instructions: values.instructions as unknown as Json,
          notes: values.notes,
          ...(kind === 'variant' ? { based_on_version_id: from.id } : {}),
        },
        p_ingredients: values.ingredients as unknown as Json,
        p_tags: tags as unknown as Json,
        ...(expectedUpdatedAt ? { p_expected_updated_at: expectedUpdatedAt } : {}),
      });
      if (error) throw error;
      const saved = data[0]!;
      const pref = await supabase
        .from('recipe_view_prefs')
        .upsert(
          { user_id: userId, recipe_id: recipeId, version_id: saved.version_id },
          { onConflict: 'user_id,recipe_id' },
        );
      if (pref.error) throw pref.error;
      return saved;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: recipeKey(recipeId) }),
        queryClient.invalidateQueries({ queryKey: ['recipe_view_prefs', recipeId] }),
        queryClient.invalidateQueries({ queryKey: ['recipe_ingredients'] }),
      ]);
    },
  });
}

/**
 * "Delete our version" (spec 4.6 Revert). Its ingredients and any view
 * preferences pointing at it cascade; plans keep working because
 * plan_recipes.version_id falls back to the original.
 */
export function useDeleteVariant(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (versionId: string) => {
      const { error, count } = await supabase
        .from('recipe_versions')
        .delete({ count: 'exact' })
        .eq('id', versionId)
        .eq('kind', 'variant');
      if (error) throw error;
      if (!count) throw new Error('That version could not be deleted');
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: recipeKey(recipeId) }),
        queryClient.invalidateQueries({ queryKey: ['recipe_view_prefs', recipeId] }),
      ]);
    },
  });
}
