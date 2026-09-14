// Re-detecting tags on a saved import reads schema.org fields back out of
// recipes.import_snapshot (spec 4.2 source 1), with no re-fetch. Pure.
import type { TagInput } from './detect';

type Structured = Pick<
  TagInput,
  'keywords' | 'recipeCuisine' | 'recipeCategory' | 'suitableForDiet'
>;

// Values arrive as a string, a comma- or semicolon-separated string, an array,
// or (microdata, some plugins) objects with a name.
function list(value: unknown): string[] {
  const items = Array.isArray(value) ? value : value == null ? [] : [value];
  return items
    .flatMap((item) => {
      const text =
        typeof item === 'string'
          ? item
          : item &&
              typeof item === 'object' &&
              typeof (item as { name?: unknown }).name === 'string'
            ? (item as { name: string }).name
            : '';
      return text.split(/[,;]/);
    })
    .map((s) => s.trim())
    .filter(Boolean);
}

export function structuredFromSnapshot(snapshot: unknown): Structured {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return {};
  const node = snapshot as Record<string, unknown>;
  return {
    keywords: list(node.keywords),
    recipeCuisine: list(node.recipeCuisine),
    recipeCategory: list(node.recipeCategory),
    suitableForDiet: list(node.suitableForDiet),
  };
}
