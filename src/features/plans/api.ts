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
    enabled: !!householdId,
    queryFn: async (): Promise<Plan | null> => {
      const { data, error } = await supabase
        .from('plans')
        .select(
          `id, week_start, status, generated_at,
           days:plan_days(day, has_meal, note),
           recipes:plan_recipes(id, recipe_id, version_id, servings_multiplier, day, position,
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

/** This week's plan status alone, for the active-plan rule. */
export function usePlanStatus(householdId: string | undefined, weekStart: string) {
  return useQuery({
    queryKey: ['plans', householdId, weekStart, 'status'],
    enabled: !!householdId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plans')
        .select('status')
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
        .maybeSingle();
      if (error) throw error;
      return data?.status ?? null;
    },
  });
}

/**
 * A week's status and whether its grocery list exists (4.7), for the Shop
 * tab's choice of week. One row, same shape whether or not the week has a
 * plan, so the caller never has to tell "no plan" from "still loading".
 */
export function usePlanListState(householdId: string | undefined, weekStart: string) {
  return useQuery({
    queryKey: ['plans', householdId, weekStart, 'list-state'],
    enabled: !!householdId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plans')
        .select('status, generated_at')
        .eq('household_id', householdId!)
        .eq('week_start', weekStart)
        .maybeSingle();
      if (error) throw error;
      return { status: data?.status ?? null, hasList: !!data?.generated_at };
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
