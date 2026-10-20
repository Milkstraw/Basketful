// Servings and plan weeks (spec 4.5). Pure.

/**
 * The stored multiplier for wanting `wanted` servings of a recipe that makes
 * `recipeServings`, unrounded, so the plan holds exactly the servings chosen
 * (#77). Unknown yield is 1x (spec 4.5 "Servings, not multipliers").
 */
export function servingsMultiplier(wanted: number, recipeServings: number | null): number {
  if (!recipeServings || recipeServings <= 0 || !(wanted > 0)) return 1;
  return wanted / recipeServings;
}

/** The servings a stored multiplier stands for, to two places (7.5 of a recipe making 6). */
export function servingsFor(recipeServings: number, multiplier: number): number {
  return Math.round(recipeServings * multiplier * 100) / 100;
}

/**
 * #77: one stepper tap: the next whole serving, never below 1. A count left
 * at a half by the old rounding (4.5) lands on 5 or 4.
 */
export function stepServings(current: number, delta: 1 | -1): number {
  return delta > 0 ? Math.floor(current) + 1 : Math.max(1, Math.ceil(current) - 1);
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
