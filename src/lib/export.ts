// "Export everything" (spec 4.10): the household's data as one JSON file, a
// backup and the input to a later "Import from export" into an empty
// household. Pure: table rows in, the file's contents out. Images come in P3.

export const EXPORT_FORMAT = 'basketful-export';
export const EXPORT_VERSION = 1;

type Row = Record<string, unknown>;

export interface ExportTables {
  household: Row;
  stores: Row[];
  /** Every tag the household can see: global seed tags and its own. */
  tags: Row[];
  recipes: Row[];
  recipe_versions: Row[];
  recipe_ingredients: Row[];
  recipe_tags: Row[];
  ingredient_catalog: Row[];
  plans: Row[];
  plan_days: Row[];
  plan_recipes: Row[];
  plan_items: Row[];
}

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exported_at: string;
  counts: Record<string, number>;
  household: Row;
  stores: Row[];
  /** Only the household's own tags; global ones are referenced by family and slug. */
  tags: Row[];
  recipes: Row[];
  recipe_versions: Row[];
  recipe_ingredients: Row[];
  recipe_tags: Row[];
  ingredient_catalog: Row[];
  plans: Row[];
  plan_days: Row[];
  plan_recipes: Row[];
  plan_items: Row[];
}

const byKeys =
  (...keys: string[]) =>
  (a: Row, b: Row) => {
    for (const key of keys) {
      const cmp = String(a[key] ?? '').localeCompare(String(b[key] ?? ''));
      if (cmp) return cmp;
    }
    return 0;
  };

/**
 * Global seed tags get new ids in every database, so a recipe_tags row
 * carries the tag's family and slug (and whether it is global) alongside
 * tag_id; an import resolves global tags by slug and household tags by the
 * exported tag rows. search_text is derived and left out.
 */
export function buildExport(tables: ExportTables, exportedAt: Date): ExportFile {
  const tagsById = new Map(tables.tags.map((t) => [t.id as string, t]));
  const recipeTags = tables.recipe_tags.map((rt) => {
    const tag = tagsById.get(rt.tag_id as string);
    return {
      ...rt,
      tag_family: tag?.family ?? null,
      tag_slug: tag?.slug ?? null,
      tag_is_global: tag ? tag.household_id == null : null,
    };
  });
  const recipes = tables.recipes.map((recipe) => {
    const copy = { ...recipe };
    delete copy.search_text;
    return copy;
  });

  const file = {
    household: tables.household,
    stores: [...tables.stores].sort(byKeys('position', 'name')),
    tags: tables.tags.filter((t) => t.household_id != null).sort(byKeys('family', 'slug')),
    recipes: recipes.sort(byKeys('created_at', 'id')),
    recipe_versions: [...tables.recipe_versions].sort(byKeys('recipe_id', 'kind', 'created_at')),
    recipe_ingredients: [...tables.recipe_ingredients].sort(
      (a, b) =>
        String(a.version_id).localeCompare(String(b.version_id)) ||
        Number(a.position) - Number(b.position),
    ),
    recipe_tags: recipeTags.sort(byKeys('recipe_id', 'tag_family', 'tag_slug')),
    ingredient_catalog: [...tables.ingredient_catalog].sort(byKeys('canonical_name')),
    plans: [...tables.plans].sort(byKeys('week_start')),
    plan_days: [...tables.plan_days].sort(
      (a, b) => String(a.plan_id).localeCompare(String(b.plan_id)) || Number(a.day) - Number(b.day),
    ),
    plan_recipes: [...tables.plan_recipes].sort(byKeys('plan_id', 'day', 'position')),
    plan_items: [...tables.plan_items].sort(byKeys('plan_id', 'store_id', 'position')),
  };

  const counts = Object.fromEntries(
    Object.entries(file)
      .filter(([, value]) => Array.isArray(value))
      .map(([key, value]) => [key, (value as Row[]).length]),
  );

  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exported_at: exportedAt.toISOString(),
    counts,
    ...file,
  };
}

/** basketful-export-2026-09-14.json, dated by the local calendar day. */
export function exportFileName(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `basketful-export-${date.getFullYear()}-${mm}-${dd}.json`;
}
