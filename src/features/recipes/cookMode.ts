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
