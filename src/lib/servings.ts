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
