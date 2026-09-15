// "Export everything" (spec 4.10, 4.4a): the household's data as one JSON
// file plus every recipe image, zipped; a backup and the input to "Import from
// export" into an empty household. Pure: rows and image bytes in, archive
// bytes out (and back). Storage and database calls live in features/settings.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

export const EXPORT_FORMAT = 'basketful-export';
/** 2 added missing_images and the zip around the JSON. Import reads 1 and 2. */
export const EXPORT_VERSION = 2;
export const EXPORT_JSON_NAME = 'basketful-export.json';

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
  version: 1 | 2;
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
  /** image_path values whose object could not be read at export time (v2). */
  missing_images?: string[];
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
export function buildExport(
  tables: ExportTables,
  exportedAt: Date,
  missingImages: string[] = [],
): ExportFile {
  // Curated Basketful recipes (household_id null) are readable by every
  // household but are not its data: leave them and their children out.
  const ownRecipes = tables.recipes.filter((r) => r.household_id != null);
  const recipeIds = new Set(ownRecipes.map((r) => r.id));
  const ownVersions = tables.recipe_versions.filter((v) => recipeIds.has(v.recipe_id));
  const versionIds = new Set(ownVersions.map((v) => v.id));

  const tagsById = new Map(tables.tags.map((t) => [t.id as string, t]));
  const recipeTags = tables.recipe_tags
    .filter((rt) => recipeIds.has(rt.recipe_id))
    .map((rt) => {
      const tag = tagsById.get(rt.tag_id as string);
      return {
        ...rt,
        tag_family: tag?.family ?? null,
        tag_slug: tag?.slug ?? null,
        tag_is_global: tag ? tag.household_id == null : null,
      };
    });
  const recipes = ownRecipes.map((recipe) => {
    const copy = { ...recipe };
    delete copy.search_text;
    return copy;
  });

  const file = {
    household: tables.household,
    stores: [...tables.stores].sort(byKeys('position', 'name')),
    tags: tables.tags.filter((t) => t.household_id != null).sort(byKeys('family', 'slug')),
    recipes: recipes.sort(byKeys('created_at', 'id')),
    recipe_versions: ownVersions.sort(byKeys('recipe_id', 'kind', 'created_at')),
    recipe_ingredients: tables.recipe_ingredients
      .filter((i) => versionIds.has(i.version_id))
      .sort(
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
    missing_images: [...missingImages].sort(),
  };
}

/** basketful-export-2026-09-14.zip, dated by the local calendar day. */
export function exportFileName(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `basketful-export-${date.getFullYear()}-${mm}-${dd}.zip`;
}

/**
 * Where a stored image lives in the zip: images/ plus its path without the
 * household prefix (`<household>/r1.jpg` becomes `images/r1.jpg`), so the
 * archive does not depend on the household it came from. null for a path
 * with no prefix.
 */
export function imageEntryName(imagePath: string): string | null {
  const slash = imagePath.indexOf('/');
  const rest = slash < 0 ? '' : imagePath.slice(slash + 1);
  return rest ? `images/${rest}` : null;
}

/**
 * The zip: the JSON at the root and each image (keyed by image_path) under
 * images/. Images are stored uncompressed; JPEGs do not shrink.
 * ponytail: built in memory in one go; fine for a household's few hundred
 * photos, stream with fflate's Zip class if exports outgrow a phone's memory.
 */
export function packExport(file: ExportFile, images: Map<string, Uint8Array>): Uint8Array {
  const entries: Zippable = { [EXPORT_JSON_NAME]: strToU8(JSON.stringify(file, null, 2)) };
  for (const [path, bytes] of images) {
    const name = imageEntryName(path);
    if (name) entries[name] = [bytes, { level: 0 }];
  }
  return zipSync(entries);
}

export class ExportFormatError extends Error {}

const TABLE_KEYS = [
  'stores',
  'tags',
  'recipes',
  'recipe_versions',
  'recipe_ingredients',
  'recipe_tags',
  'ingredient_catalog',
  'plans',
  'plan_days',
  'plan_recipes',
  'plan_items',
] as const;

const NOT_AN_EXPORT = 'This file is not a Basketful export.';

/** Checks what import relies on before anything is written; the RPC re-checks. */
export function parseExport(value: unknown): ExportFile {
  if (typeof value !== 'object' || value === null) throw new ExportFormatError(NOT_AN_EXPORT);
  const file = value as Record<string, unknown>;
  if (file.format !== EXPORT_FORMAT) throw new ExportFormatError(NOT_AN_EXPORT);
  if (file.version !== 1 && file.version !== 2) {
    throw new ExportFormatError(
      `This export is version ${String(file.version)}; this app reads versions 1 and 2.`,
    );
  }
  const missing = TABLE_KEYS.filter((key) => !Array.isArray(file[key]));
  if (missing.length) {
    throw new ExportFormatError(`This export is incomplete: no ${missing.join(', ')}.`);
  }
  return value as ExportFile;
}

export interface ExportArchive {
  file: ExportFile;
  /** Image bytes keyed by zip entry name (images/...). Empty for a bare JSON export. */
  images: Map<string, Uint8Array>;
}

/** Reads a .zip export, or a bare .json one (v1 exports were JSON only). */
export function readExportArchive(bytes: Uint8Array): ExportArchive {
  const images = new Map<string, Uint8Array>();
  let json: string;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    // "PK": a zip.
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch {
      throw new ExportFormatError('This zip file is damaged.');
    }
    const jsonEntry = entries[EXPORT_JSON_NAME];
    if (!jsonEntry) throw new ExportFormatError(`This zip has no ${EXPORT_JSON_NAME}.`);
    json = strFromU8(jsonEntry);
    for (const [name, data] of Object.entries(entries)) {
      if (name.startsWith('images/') && data.length) images.set(name, data);
    }
  } else {
    json = strFromU8(bytes);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ExportFormatError(NOT_AN_EXPORT);
  }
  return { file: parseExport(parsed), images };
}

export interface ImageUpload {
  entry: string;
  /** The object path in the target household; the RPC re-prefixes image_path the same way. */
  path: string;
  contentType: string;
  bytes: Uint8Array;
}

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** One upload per distinct recipe image the archive actually contains. */
export function importImageUploads(archive: ExportArchive, householdId: string): ImageUpload[] {
  const uploads = new Map<string, ImageUpload>();
  for (const recipe of archive.file.recipes) {
    const entry = typeof recipe.image_path === 'string' ? imageEntryName(recipe.image_path) : null;
    const bytes = entry ? archive.images.get(entry) : undefined;
    if (!entry || !bytes || uploads.has(entry)) continue;
    const ext = entry.slice(entry.lastIndexOf('.') + 1).toLowerCase();
    uploads.set(entry, {
      entry,
      path: `${householdId}/${entry.slice('images/'.length)}`,
      contentType: CONTENT_TYPES[ext] ?? 'image/jpeg',
      bytes,
    });
  }
  return [...uploads.values()];
}

/** What the confirm dialog lists. */
export function importCounts(archive: ExportArchive) {
  const { file } = archive;
  return {
    recipes: file.recipes.length,
    plans: file.plans.length,
    stores: file.stores.length,
    catalog: file.ingredient_catalog.length,
    tags: file.tags.length,
    images: importImageUploads(archive, '').length,
  };
}

/**
 * import_household's p_data: the export as-is, except a recipe keeps
 * image_path only when its image was uploaded, so no row points at a missing
 * object. Ids and household ids stay; the RPC replaces them.
 */
export function importPayload(file: ExportFile, uploadedEntries: Set<string>): ExportFile {
  return {
    ...file,
    recipes: file.recipes.map((recipe) => {
      const entry =
        typeof recipe.image_path === 'string' ? imageEntryName(recipe.image_path) : null;
      return entry && uploadedEntries.has(entry) ? recipe : { ...recipe, image_path: null };
    }),
  };
}
