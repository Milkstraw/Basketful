// Servings and plan weeks (spec 4.5). Pure.

/**
 * The stored multiplier for wanting `wanted` servings of a recipe that makes
 * `recipeServings`: rounded to the nearest 0.25, at least 0.25. Unknown
 * yield is 1x (spec 4.5 "Servings, not multipliers").
 */
export function servingsMultiplier(wanted: number, recipeServings: number | null): number {
  if (!recipeServings || recipeServings <= 0 || !(wanted > 0)) return 1;
  return Math.max(0.25, Math.round((wanted / recipeServings) * 4) / 4);
}

/** The servings a stored multiplier stands for, to two places (7.5 of a recipe making 6). */
export function servingsFor(recipeServings: number, multiplier: number): number {
  return Math.round(recipeServings * multiplier * 100) / 100;
}

/**
 * #77: one stepper tap on servings the plan holds. The plan stores the
 * multiplier to the nearest 0.25, so a tap moves to the next count that
 * changes it, shown as the servings it stands for: a recipe making 8 steps
 * 8 -> 10, one making 2 steps 2 -> 3. Never below the 0.25 floor; stays put
 * when nothing smaller exists.
 */
export function stepPlannedServings(
  current: number,
  delta: 1 | -1,
  recipeServings: number,
): number {
  const now = servingsMultiplier(current, recipeServings);
  const start = delta > 0 ? Math.floor(current) + 1 : Math.ceil(current) - 1;
  // A quarter of the yield is the furthest the next stored value can be.
  for (let n = start; n >= 1 && Math.abs(n - current) <= recipeServings / 4 + 1; n += delta) {
    const next = servingsMultiplier(n, recipeServings);
    if (next !== now) return servingsFor(recipeServings, next);
  }
  return current;
}

/**
 * The plan week containing `today` as a local `YYYY-MM-DD` string, starting
 * on `weekStartDow` (0 = Sunday). Local calendar math, never toISOString,
 * which would shift the day near midnight (spec P2-01).
 */
export function weekStart(today: Date, weekStartDow: number): string {
  const back = (today.getDay() - weekStartDow + 7) % 7;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
  const mm = String(start.getMonth() + 1).padStart(2, '0');
  const dd = String(start.getDate()).padStart(2, '0');
  return `${start.getFullYear()}-${mm}-${dd}`;
}
