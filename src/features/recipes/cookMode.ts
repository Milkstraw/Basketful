// Cook mode step highlighting (PLAN.md screen 9: "step ingredients
// highlighted when a step mentions them, simple substring match on
// ingredient names"). Pure text splitting, no Supabase calls.

/** `text` split on every ingredient-name match, longest names first so "egg" doesn't shadow "egg yolk". */
export function highlightStep(
  text: string,
  ingredientNames: string[],
): { text: string; matched: boolean }[] {
  const names = [...new Set(ingredientNames.filter((n) => n.trim()))].sort(
    (a, b) => b.length - a.length,
  );
  if (!names.length) return [{ text, matched: false }];

  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'ig');
  return text.split(re).map((part, i) => ({ text: part, matched: i % 2 === 1 }));
}

// #80: Cook mode's exit returns to the recipe instead of pushing a second copy
// of it. The recipe page marks the link it opens Cook mode with, and leaves the
// servings it was showing on its own history entry so they survive the trip.

/** Router state on the Cook mode entry when the recipe page opened it. */
export const FROM_RECIPE = { fromRecipe: true } as const;

/** True when Cook mode was opened from the recipe page, so exit can step back. */
export function openedFromRecipe(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as { fromRecipe?: unknown }).fromRecipe === true
  );
}

/** The servings a recipe entry asked to be shown with, or null. */
export function returnServings(state: unknown): number | null {
  if (typeof state !== 'object' || state === null) return null;
  const servings = (state as { servings?: unknown }).servings;
  return typeof servings === 'number' && Number.isInteger(servings) && servings > 0
    ? servings
    : null;
}
