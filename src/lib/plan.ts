// #146: free and premium plans. Plain data in, plain data out. The numbers
// come from the database (plan_limits() through household_plan()); nothing
// here keeps its own copy.

export type PlanName = 'free' | 'premium';
export type LimitKey = 'recipes' | 'imports' | 'stores' | 'members';

export interface HouseholdPlan {
  plan: PlanName;
  limits: Record<LimitKey, number>;
  usage: Record<LimitKey, number>;
}

/** The order the Plan screen lists them in, with the noun for each count. */
export const LIMITS: { key: LimitKey; noun: string; note?: string }[] = [
  { key: 'recipes', noun: 'recipes', note: 'Archived recipes and Basketful recipes do not count.' },
  { key: 'imports', noun: 'imports this month' },
  { key: 'stores', noun: 'stores' },
  { key: 'members', noun: 'members' },
];

/** What premium adds, for the Plan screen and the cook mode lock. */
export const PREMIUM_ADDS = [
  'Unlimited recipes and imports',
  'Unlimited stores and household members',
  'Cook mode: one step at a time, with the screen kept on',
];

export const isFree = (plan: HouseholdPlan | null | undefined): boolean => plan?.plan === 'free';

/** True when a free household has used all of one limit. */
export function atLimit(plan: HouseholdPlan | null | undefined, key: LimitKey): boolean {
  return isFree(plan) && plan!.usage[key] >= plan!.limits[key];
}

/** "14 of 20 recipes". */
export function usageLine(plan: HouseholdPlan, key: LimitKey, noun: string): string {
  return `${plan.usage[key]} of ${plan.limits[key]} ${noun}`;
}

/**
 * The household-worded message the database raises for a plan limit
 * (errcode BF402), or null for any other error.
 */
export function planLimitMessage(error: unknown): string | null {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return code === 'BF402' && typeof message === 'string' && message ? message : null;
}
