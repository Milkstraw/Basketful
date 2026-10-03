// #84: which saved recipes the Settings list names. Pure: recipes with their
// versions and ingredients in, the ones needing a look out.
import { pickVersion } from '@/features/recipes/versions';
import { checkRecipe, needsCheck } from '@/lib/ingredients/recipeCheck';
import type { MatchCatalogRow } from '@/lib/ingredients/stepMatch';
import type { Step } from '@/lib/instructions';

export interface RecipeWithVersions {
  id: string;
  versions: {
    id: string;
    kind: 'original' | 'variant';
    scope: 'household' | 'user';
    scope_user_id: string | null;
    title: string;
    instructions: Step[] | null;
    is_locked: boolean;
    ingredients: { position: number; name: string; raw_text: string | null }[];
  }[];
}

export interface RecipeToCheck {
  id: string;
  versionId: string;
  title: string;
  unmatched: string[];
  broken: string[];
  /** The broken names are in an import nobody has edited, so a re-import or a copy fixes them. */
  lockedOriginal: boolean;
}

/** The recipes with two or more unmatched ingredients or any broken name, by title. */
export function recipesToCheck(
  recipes: RecipeWithVersions[],
  catalog: MatchCatalogRow[],
  userId: string | undefined,
): RecipeToCheck[] {
  const out: RecipeToCheck[] = [];
  for (const recipe of recipes) {
    // The version the recipe opens on: the viewer's own, else the household's, else the original.
    const version = pickVersion(recipe.versions, { userId });
    if (!version) continue;
    const rows = [...version.ingredients].sort((a, b) => a.position - b.position);
    const check = checkRecipe(version.instructions ?? [], rows, catalog);
    if (!needsCheck(check)) continue;
    out.push({
      id: recipe.id,
      versionId: version.id,
      title: version.title,
      ...check,
      lockedOriginal: check.broken.length > 0 && version.kind === 'original' && version.is_locked,
    });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}
