// Plan screen data (spec 4.5): one week's plan with its days and recipe
// cards, and the screen's writes. Multi-table writes are RPCs (0012).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { regenerateIfGenerated } from './listApi';
import { moveRecipe, swapRecipes } from './move';
import type { Plan, PlanRecipe } from './plan';

export const planKey = (householdId: string | undefined, weekStart: string) =>
  ['plans', householdId, weekStart] as const;

export function usePlan(householdId: string | undefined, weekStart: string) {
  return useQuery({
    queryKey: planKey(householdId, weekStart),
    meta: { errorCode: 'E1501' },
    enabled: !!householdId,
    queryFn: async (): Promise<Plan | null> => {
      const { data, error } = await supabase
        .from('plans')
        .select(
          `id, week_start, status, generated_at, cooked_at,
           days:plan_days(day, has_meal, note),
           recipes:plan_recipes(id, recipe_id, version_id, servings_multiplier, day, position, ingredients_bought,
             recipe:recipes(id, tint, rating, image_path,
               versions:recipe_versions(id, kind, scope, scope_user_id, title, servings, updated_at)))`,
        )
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as Plan | null;
    },
  });
}

/**
 * refetchType 'all' for the same reason as useAddToWeek: most of the writes
 * below regenerate the grocery list (4.7), and its query is inactive while the
 * plan screen is open, so Shop would otherwise open on the list as it was
 * before the change. useMovePlanRecipe and useSwapPlanRecipes keep the
 * 'active' default - both are optimistic and fire on every drag, neither
 * changes which recipes the week holds, so the grocery list is unaffected and
 * refetching every cached week would be needless chatter.
 */
function useInvalidatePlans() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['plans'], refetchType: 'all' });
}

/**
 * P2-02: move a card (drag, "Move to…", up/down). The cache takes the move
 * at once through move.ts, the same rules the RPC applies, and rolls back
 * if the server refuses it.
 */
export function useMovePlanRecipe(householdId: string | undefined, weekStart: string) {
  const queryClient = useQueryClient();
  const key = planKey(householdId, weekStart);
  return useMutation({
    mutationFn: async (args: {
      id: string;
      day: number | null;
      index: number;
      /** P3-10: a night that is off turns on rather than refusing the card. */
      turnDayOn?: boolean;
    }) => {
      const { error } = await supabase.rpc('move_plan_recipe', {
        p_plan_recipe_id: args.id,
        // The generated type says number; null (Unscheduled) is a valid smallint argument.
        p_day: args.day as number,
        p_index: args.index,
        p_turn_day_on: args.turnDayOn ?? false,
      });
      if (error) throw error;
    },
    onMutate: async ({ id, day, index, turnDayOn }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Plan | null>(key);
      if (previous) {
        queryClient.setQueryData(key, {
          ...previous,
          days:
            turnDayOn && day !== null
              ? previous.days.map((d) => (d.day === day ? { ...d, has_meal: true, note: null } : d))
              : previous.days,
          recipes: moveRecipe(previous.recipes, id, day, index),
        } satisfies Plan);
      }
      return { previous };
    },
    onError: (_error, _args, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['plans'] }),
  });
}

/**
 * P3-10: two cards trade places, for a drop on a day that already has its
 * meal. Optimistic through move.ts like a move, and rolled back the same way.
 */
export function useSwapPlanRecipes(householdId: string | undefined, weekStart: string) {
  const queryClient = useQueryClient();
  const key = planKey(householdId, weekStart);
  return useMutation({
    mutationFn: async (args: { a: string; b: string }) => {
      const { error } = await supabase.rpc('swap_plan_recipes', { p_a: args.a, p_b: args.b });
      if (error) throw error;
    },
    onMutate: async ({ a, b }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Plan | null>(key);
      if (previous) {
        queryClient.setQueryData(key, {
          ...previous,
          recipes: swapRecipes(previous.recipes, a, b),
        } satisfies Plan);
      }
      return { previous };
    },
    onError: (_error, _args, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['plans'] }),
  });
}

export function useSetPlanDay(householdId: string | undefined, weekStart: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: async (args: { day: number; hasMeal: boolean; note: string | null }) => {
      const { error } = await supabase.rpc('set_plan_day', {
        p_household_id: householdId!,
        p_week_start: weekStart,
        p_day: args.day,
        p_has_meal: args.hasMeal,
        p_note: args.note ?? '',
      });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

/**
 * P2-10 "Finish shopping": done status, cooked stats, and the optional
 * roll-over in one idempotent RPC. Resolves to next week's plan id when items
 * were rolled over.
 */
export function useFinishPlan() {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: async (args: { planId: string; rollOver: boolean }) => {
      const { data, error } = await supabase.rpc('finish_plan', {
        p_plan_id: args.planId,
        p_roll_over: args.rollOver,
      });
      if (error) throw error;
      return data;
    },
    onSettled: invalidate,
  });
}

/**
 * #133 "Everything's cooked": cooked stats for the cards that stay, and the
 * chosen cards carried into next week, in one idempotent RPC. Resolves to
 * next week's plan id when anything moved; its list, if built, is rebuilt
 * when a moved card's ingredients go back on it.
 */
export function useFinishCooking() {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: async (args: {
      planId: string;
      moves: { plan_recipe_id: string; add_ingredients: boolean }[];
    }) => {
      const { data, error } = await supabase.rpc('finish_cooking', {
        p_plan_id: args.planId,
        p_moves: args.moves,
      });
      if (error) throw error;
      // A card moved with its food already bought adds nothing to the list.
      if (data && args.moves.some((m) => m.add_ingredients)) await regenerateIfGenerated(data);
      return data;
    },
    onSettled: invalidate,
  });
}

/** Error code copy_last_week raises when the week already has recipes or items. */
export const WEEK_NOT_EMPTY = 'BF409';

export function useCopyLastWeek(householdId: string | undefined, weekStart: string) {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('copy_last_week', {
        p_household_id: householdId!,
        p_week_start: weekStart,
      });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

/** #77: one plan card, as the recipe page opened from it needs it. */
export interface PlanCard {
  id: string;
  plan_id: string;
  recipe_id: string;
  version_id: string | null;
  servings_multiplier: number;
  day: number | null;
  plan: { week_start: string };
}

/** Under 'plans' so every plan write (useUpdatePlanRecipe among them) refreshes it. */
export const planCardKey = (id: string | null) => ['plans', 'card', id] as const;

/** The card, or null once it is gone or was never this household's (RLS hides it). */
export function usePlanCard(id: string | null) {
  return useQuery({
    queryKey: planCardKey(id),
    enabled: !!id,
    queryFn: async (): Promise<PlanCard | null> => {
      const { data, error } = await supabase
        .from('plan_recipes')
        .select(
          'id, plan_id, recipe_id, version_id, servings_multiplier, day, plan:plans(week_start)',
        )
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data as PlanCard | null;
    },
  });
}

export function useUpdatePlanRecipe() {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: async (args: {
      id: string;
      planId: string;
      multiplier?: number;
      versionId?: string;
    }) => {
      const { error } = await supabase
        .from('plan_recipes')
        .update({
          ...(args.multiplier !== undefined ? { servings_multiplier: args.multiplier } : {}),
          ...(args.versionId !== undefined ? { version_id: args.versionId } : {}),
        })
        .eq('id', args.id);
      if (error) throw error;
      await regenerateIfGenerated(args.planId);
    },
    onSettled: invalidate,
  });
}

export function useRemovePlanRecipe() {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: async ({ id, planId }: { id: string; planId: string }) => {
      const { error } = await supabase.from('plan_recipes').delete().eq('id', id);
      if (error) throw error;
      await regenerateIfGenerated(planId);
    },
    onSettled: invalidate,
  });
}

/** Undo for a removal: the same row back, same id, day, and position. */
export function useRestorePlanRecipe() {
  const invalidate = useInvalidatePlans();
  return useMutation({
    mutationFn: async ({ planId, recipe }: { planId: string; recipe: PlanRecipe }) => {
      const { error } = await supabase.from('plan_recipes').insert({
        id: recipe.id,
        plan_id: planId,
        recipe_id: recipe.recipe_id,
        version_id: recipe.version_id,
        servings_multiplier: recipe.servings_multiplier,
        day: recipe.day,
        position: recipe.position,
        ingredients_bought: recipe.ingredients_bought,
      });
      if (error) throw error;
      await regenerateIfGenerated(planId);
    },
    onSettled: invalidate,
  });
}

/** "How was it?" (4.5): household-level rating on the recipe; tapping the same thumb clears it. */
export function useSetRating() {
  const invalidate = useInvalidatePlans();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      recipeId,
      rating,
    }: {
      recipeId: string;
      rating: 'up' | 'down' | null;
    }) => {
      const { error } = await supabase.from('recipes').update({ rating }).eq('id', recipeId);
      if (error) throw error;
    },
    onSettled: async () => {
      await Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['recipes'] })]);
    },
  });
}
