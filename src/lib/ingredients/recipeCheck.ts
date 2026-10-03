// #84: which recipes need a look. Pure: steps, ingredient rows and the catalog
// in, what is unmatched and what looks broken out. Spec docs/specs/84-recipes-to-check.md.
import { matchStepIngredients, type MatchCatalogRow, type MatchIngredient } from './stepMatch';

export interface RecipeCheck {
  /** Names no step uses or mentions. Empty for a recipe with no steps. */
  unmatched: string[];
  /** Names carrying parser leftovers. */
  broken: string[];
}

/** An unmatched bracket, a leading "/", "each " or "other:", or "to " before an amount. */
export function hasBrokenName(name: string): boolean {
  let depth = 0;
  for (const c of name) {
    if (c === '(') depth++;
    else if (c === ')' && --depth < 0) return true;
  }
  return (
    depth !== 0 ||
    /^\s*\//.test(name) ||
    /^\s*(?:each\s|other:)/i.test(name) ||
    /^\s*to\s+[\d¼-¾⅐-⅞]/i.test(name)
  );
}

export function checkRecipe(
  steps: { text: string }[],
  rows: MatchIngredient[],
  catalog: MatchCatalogRow[] = [],
): RecipeCheck {
  const { alsoNeeded } = matchStepIngredients(steps, rows, catalog);
  return {
    unmatched: alsoNeeded.map((x) => rows[x.index]!.name),
    broken: rows.map((r) => r.name).filter(hasBrokenName),
  };
}

/** One missing ingredient in a step is normal ("salt"); two or more, or any broken name, is not. */
export const needsCheck = (c: RecipeCheck) => c.unmatched.length >= 2 || c.broken.length > 0;

/** The sentences for the recipe form: none when there is nothing to say. */
export function checkNote(c: RecipeCheck): string[] {
  const lines: string[] = [];
  if (c.unmatched.length >= 2) {
    lines.push(
      `${c.unmatched.length} ingredients aren't in any step: ${c.unmatched.join(', ')}. Check their names before saving.`,
    );
  }
  if (c.broken.length) {
    lines.push(`Looks broken: ${c.broken.join(', ')}. Fix the name before saving.`);
  }
  return lines;
}
