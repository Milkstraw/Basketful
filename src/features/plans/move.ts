// Reordering recipe cards on the plan (spec 4.5 "Reordering"). Pure: the
// same rules move_plan_recipe applies in the database, used here for the
// optimistic update so a drop lands before the server answers.

export interface Placement {
  id: string;
  /** Plan day (offset from week start); null is Unscheduled. */
  day: number | null;
  position: number;
}

/** An index past any list's end: appends. Fits the RPC's integer argument. */
export const END = 2 ** 31 - 1;

const inList = <T extends Placement>(cards: T[], day: number | null) =>
  cards.filter((c) => c.day === day).sort((a, b) => a.position - b.position);

/**
 * Moves one card to `toIndex` in `toDay`'s list (clamped to its end) and
 * renumbers the source and target lists 0..n. Every other card is untouched.
 */
export function moveRecipe<T extends Placement>(
  cards: T[],
  id: string,
  toDay: number | null,
  toIndex: number,
): T[] {
  const moving = cards.find((c) => c.id === id);
  if (!moving) return cards;
  const next = new Map<string, T>();
  const renumber = (list: T[], day: number | null) =>
    list.forEach((c, position) => next.set(c.id, { ...c, day, position }));

  const target = inList(cards, toDay).filter((c) => c.id !== id);
  const index = Math.max(0, Math.min(toIndex, target.length));
  target.splice(index, 0, moving);
  renumber(target, toDay);
  if (moving.day !== toDay) {
    renumber(
      inList(cards, moving.day).filter((c) => c.id !== id),
      moving.day,
    );
  }
  return cards.map((c) => next.get(c.id) ?? c);
}

/**
 * Two cards trade places (4.5 "Rearrange the week"): each takes the other's
 * day and position, so the card leaving a day lands exactly where the other
 * one was, Unscheduled included. Mirrors swap_plan_recipes.
 */
export function swapRecipes<T extends Placement>(cards: T[], aId: string, bId: string): T[] {
  const a = cards.find((c) => c.id === aId);
  const b = cards.find((c) => c.id === bId);
  if (!a || !b || a.id === b.id) return cards;
  return cards.map((c) =>
    c.id === a.id
      ? { ...c, day: b.day, position: b.position }
      : c.id === b.id
        ? { ...c, day: a.day, position: a.position }
        : c,
  );
}

/** "Move up / down": one step within the card's own list; a no-op at either end. */
export function moveStep<T extends Placement>(cards: T[], id: string, delta: -1 | 1): T[] {
  const card = cards.find((c) => c.id === id);
  if (!card) return cards;
  const index = inList(cards, card.day).findIndex((c) => c.id === id);
  return moveRecipe(cards, id, card.day, index + delta < 0 ? 0 : index + delta);
}

/** Toggling a day off: its cards go to the end of Unscheduled, in their order. */
export function dayOff<T extends Placement>(cards: T[], day: number): T[] {
  return inList(cards, day).reduce((acc, card) => moveRecipe(acc, card.id, null, END), cards);
}
