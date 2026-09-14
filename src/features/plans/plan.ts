// Plan screen view logic (spec 4.5). Pure: the loaded plan in, what the
// screen shows out.
import { versionLabel, type VersionRef } from '@/features/recipes/versions';

export interface PlanVersion extends VersionRef {
  title: string;
  servings: number | null;
  updated_at: string;
}

export interface PlanRecipe {
  id: string;
  recipe_id: string;
  version_id: string | null;
  servings_multiplier: number;
  day: number | null;
  position: number;
  recipe: {
    id: string;
    tint: number;
    rating: 'up' | 'down' | null;
    versions: PlanVersion[];
  };
}

export interface PlanDay {
  day: number;
  has_meal: boolean;
  note: string | null;
}

export interface Plan {
  id: string;
  week_start: string;
  status: 'planning' | 'shopping' | 'done';
  generated_at: string | null;
  days: PlanDay[];
  recipes: PlanRecipe[];
}

/** The version a card shows: the stored one, else the original (a deleted variant, 4.6). */
export function cardVersion(recipe: PlanRecipe): PlanVersion | undefined {
  const { versions } = recipe.recipe;
  return (
    versions.find((v) => v.id === recipe.version_id) ?? versions.find((v) => v.kind === 'original')
  );
}

/** Servings the multiplier stands for, or null when the recipe's yield is unknown. */
export function cardServings(recipe: PlanRecipe): number | null {
  const servings = cardVersion(recipe)?.servings;
  return servings ? Math.round(servings * recipe.servings_multiplier * 100) / 100 : null;
}

/** "4 servings · our version"; the version only when the recipe has more than one. */
export function cardMeta(recipe: PlanRecipe): string {
  const version = cardVersion(recipe);
  const servings = cardServings(recipe);
  const parts = [
    servings === null
      ? `${recipe.servings_multiplier}x, yield unknown`
      : `${servings} ${servings === 1 ? 'serving' : 'servings'}`,
  ];
  if (version && recipe.recipe.versions.length > 1) parts.push(versionLabel(version).toLowerCase());
  return parts.join(' · ');
}

/** Seven day rows (every day present even before the plan exists) with their cards in order. */
export function planRows(plan: Plan | null): {
  days: (PlanDay & { recipes: PlanRecipe[] })[];
  unscheduled: PlanRecipe[];
} {
  const recipes = [...(plan?.recipes ?? [])].sort((a, b) => a.position - b.position);
  const days = Array.from({ length: 7 }, (_, day) => ({
    ...(plan?.days.find((d) => d.day === day) ?? { day, has_meal: true, note: null }),
    recipes: recipes.filter((r) => r.day === day),
  }));
  return { days, unscheduled: recipes.filter((r) => r.day === null) };
}

/** Header counts: "n dinners planned, m days off". A dinner is a meal day with a recipe on it. */
export function planCounts(plan: Plan | null): { dinners: number; daysOff: number } {
  const { days } = planRows(plan);
  return {
    dinners: days.filter((d) => d.has_meal && d.recipes.length > 0).length,
    daysOff: days.filter((d) => !d.has_meal).length,
  };
}
