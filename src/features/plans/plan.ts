// Plan screen view logic (spec 4.5). Pure: the loaded plan in, what the
// screen shows out.
import { versionLabel, type VersionRef } from '@/features/recipes/versions';
import type { PlanLine } from '@/lib/ingredients/merge';
import { servingsFor } from '@/lib/servings';
import { END } from './move';
import { dayLabel } from './weeks';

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
  /** Carried over by "Everything's cooked" with its ingredients already bought (#133). */
  ingredients_bought: boolean;
  recipe: {
    id: string;
    tint: number;
    rating: 'up' | 'down' | null;
    /** Stored photo (4.4a), shown as the card's thumbnail; null shows the tint square. */
    image_path: string | null;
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
  /** Set by "Everything's cooked" (#133). */
  cooked_at: string | null;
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
  return servings ? servingsFor(servings, recipe.servings_multiplier) : null;
}

/**
 * #77: where a card opens. The card's own version, so a card on the original
 * does not open on the viewer's variant, and the card's id, so the recipe page
 * shows this card's servings and saves a change back to it.
 */
export function cardLink(recipe: PlanRecipe): string {
  const version = cardVersion(recipe);
  const params = new URLSearchParams(version ? { version: version.id } : {});
  params.set('planRecipe', recipe.id);
  return `/recipes/${recipe.recipe_id}?${params}`;
}

/** #77: "Planned for Mon 5", or "Planned for Unscheduled", for the recipe page. */
export function plannedFor(weekStart: string, day: number | null): string {
  if (day === null) return 'Planned for Unscheduled';
  const { weekday, date } = dayLabel(weekStart, day);
  return `Planned for ${weekday.charAt(0)}${weekday.slice(1).toLowerCase()} ${date}`;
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

/** A day row on the plan screen: the stored day plus the cards on it, in order. */
export type PlanDayRow = PlanDay & { recipes: PlanRecipe[] };

/** Seven day rows (every day present even before the plan exists) with their cards in order. */
export function planRows(plan: Plan | null): {
  days: PlanDayRow[];
  unscheduled: PlanRecipe[];
} {
  const recipes = [...(plan?.recipes ?? [])].sort((a, b) => a.position - b.position);
  const days = Array.from({ length: 7 }, (_, day) => ({
    ...(plan?.days.find((d) => d.day === day) ?? { day, has_meal: true, note: null }),
    recipes: recipes.filter((r) => r.day === day),
  }));
  return { days, unscheduled: recipes.filter((r) => r.day === null) };
}

/**
 * 4.5 "One meal a day": a day takes a card only when it has a meal and holds
 * none yet. A card already on the day counts as its own home, so "Move to…"
 * and a drag never treat a card's own day as full. Days carrying more than
 * one card from before the rule still show every card; they just take no more.
 */
export function dayTakesRecipe(day: PlanDayRow, movingId?: string): boolean {
  return day.has_meal && day.recipes.every((r) => r.id === movingId);
}

/** What a card dropped on a day (or on the Unscheduled tray) does. */
export type PlanDrop =
  | { kind: 'move'; id: string; day: number | null; index: number; turnDayOn: boolean }
  | { kind: 'swap'; a: string; b: string }
  | null;

/**
 * 4.5 "Rearrange the week": where a dropped card lands. An empty night takes
 * it, a night that is off takes it and turns on, and a night that already has
 * its meal trades places with it. Dropping a card back where it started, or
 * on the tray it is already in, does nothing.
 */
export function resolveDrop(
  rows: { days: PlanDayRow[]; unscheduled: PlanRecipe[] },
  id: string,
  day: number | null,
): PlanDrop {
  const card = [...rows.days.flatMap((d) => d.recipes), ...rows.unscheduled].find(
    (r) => r.id === id,
  );
  if (!card || card.day === day) return null;
  if (day === null) return { kind: 'move', id, day: null, index: END, turnDayOn: false };
  const row = rows.days.find((d) => d.day === day);
  if (!row) return null;
  const occupant = row.recipes.find((r) => r.id !== id);
  if (occupant) return { kind: 'swap', a: id, b: occupant.id };
  return { kind: 'move', id, day, index: 0, turnDayOn: !row.has_meal };
}

/** Every stored photo on the week's cards, deduped, for one signed-URL request (4.4a). */
export function planImagePaths(plan: Plan | null): string[] {
  return [...new Set((plan?.recipes ?? []).flatMap((r) => r.recipe.image_path ?? []))];
}

/** Header counts: "n dinners planned, m days off". A dinner is a meal day with a recipe on it. */
export function planCounts(plan: Plan | null): { dinners: number; daysOff: number } {
  const { days } = planRows(plan);
  return {
    dinners: days.filter((d) => d.has_meal && d.recipes.length > 0).length,
    daysOff: days.filter((d) => !d.has_meal).length,
  };
}

/**
 * Spec 6 "Data integrity": the list is out of date when a version a card uses
 * was saved after the list was generated. Never before the first generation.
 */
export function listOutOfDate(plan: Plan | null): boolean {
  if (!plan?.generated_at) return false;
  const generated = Date.parse(plan.generated_at);
  // A card whose food was already bought (#133) puts nothing on the list.
  return plan.recipes.some((r) => {
    if (r.ingredients_bought) return false;
    const version = cardVersion(r);
    return !!version && Date.parse(version.updated_at) > generated;
  });
}

/** A plan card with its versions' ingredient lines, as the list generator loads it. */
export interface ListRecipe {
  version_id: string | null;
  servings_multiplier: number;
  day: number | null;
  position: number;
  recipe_id: string;
  ingredients_bought: boolean;
  recipe: {
    versions: (VersionRef & {
      title: string;
      ingredients: {
        position: number;
        raw_text: string;
        quantity: number | null;
        quantity_max: number | null;
        unit: string | null;
        name: string;
        is_optional: boolean;
      }[];
    })[];
  };
}

/**
 * 4.7: every ingredient line of every card, from the card's version or the
 * original, in plan order (days, then Unscheduled) so the list reads the way
 * the week does. Cards on off days still count.
 */
export function planLines(recipes: ListRecipe[]): PlanLine[] {
  return recipes
    .filter((r) => !r.ingredients_bought)
    .sort((a, b) => (a.day ?? 7) - (b.day ?? 7) || a.position - b.position)
    .flatMap((r) => {
      const { versions } = r.recipe;
      const version =
        versions.find((v) => v.id === r.version_id) ?? versions.find((v) => v.kind === 'original');
      if (!version) return [];
      return [...version.ingredients]
        .sort((a, b) => a.position - b.position)
        .map((i) => ({
          recipe_id: r.recipe_id,
          version_id: version.id,
          title: version.title,
          raw_text: i.raw_text,
          quantity: i.quantity,
          quantity_max: i.quantity_max,
          unit: i.unit,
          name: i.name,
          is_optional: i.is_optional,
          multiplier: r.servings_multiplier,
        }));
    });
}

/** "Everything's cooked" (#133): a card starts ticked to move when its recipe has no thumbs yet. */
export function startsTicked(recipe: PlanRecipe): boolean {
  return recipe.recipe.rating === null;
}
