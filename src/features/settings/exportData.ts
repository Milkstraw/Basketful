// Reads everything spec 4.10 exports. RLS limits every table to the caller's
// household plus the global tags and curated Basketful recipes; buildExport
// drops the global rows, so the file is the household's data.
import { RECIPE_IMAGES_BUCKET } from '@/features/recipes/images';
import {
  buildExport,
  exportFileName,
  packExport,
  type ExportFile,
  type ExportTables,
} from '@/lib/export';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';

// PostgREST returns at most 1000 rows per request (supabase/config.toml
// max_rows), so larger tables are read a page at a time in a stable order.
const PAGE = 1000;

type TableName = Exclude<keyof ExportTables, 'household'>;

async function readAll(table: TableName, orderBy: string[]): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from(table).select('*');
    for (const column of orderBy) query = query.order(column);
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as Record<string, unknown>[]));
    if (data.length < PAGE) return rows;
  }
}

export interface LoadedExport {
  file: ExportFile;
  /** Image bytes keyed by image_path. */
  images: Map<string, Uint8Array>;
}

/**
 * Reads every recipe's stored image. A failed read never fails the export;
 * its path goes into missing_images instead.
 * ponytail: sequential; parallelize if a big library makes export slow.
 */
async function readImages(recipes: Record<string, unknown>[]) {
  const images = new Map<string, Uint8Array>();
  const missing: string[] = [];
  const paths = new Set(
    recipes.map((r) => r.image_path).filter((p): p is string => typeof p === 'string'),
  );
  for (const path of paths) {
    try {
      const { data, error } = await supabase.storage.from(RECIPE_IMAGES_BUCKET).download(path);
      if (error) throw error;
      images.set(path, new Uint8Array(await data.arrayBuffer()));
    } catch (error) {
      reportError(error, { event: 'export_image_download' });
      missing.push(path);
    }
  }
  return { images, missing };
}

export async function loadExport(householdId: string, now = new Date()): Promise<LoadedExport> {
  const household = await supabase.from('households').select('*').eq('id', householdId).single();
  if (household.error) throw household.error;

  const [
    stores,
    tags,
    recipes,
    recipe_versions,
    recipe_ingredients,
    recipe_tags,
    ingredient_catalog,
    plans,
    plan_days,
    plan_recipes,
    plan_items,
  ] = await Promise.all([
    readAll('stores', ['id']),
    readAll('tags', ['id']),
    readAll('recipes', ['id']),
    readAll('recipe_versions', ['id']),
    readAll('recipe_ingredients', ['id']),
    readAll('recipe_tags', ['recipe_id', 'tag_id']),
    readAll('ingredient_catalog', ['id']),
    readAll('plans', ['id']),
    readAll('plan_days', ['plan_id', 'day']),
    readAll('plan_recipes', ['id']),
    readAll('plan_items', ['id']),
  ]);

  const { images, missing } = await readImages(recipes);
  const file = buildExport(
    {
      household: household.data,
      stores,
      tags,
      recipes,
      recipe_versions,
      recipe_ingredients,
      recipe_tags,
      ingredient_catalog,
      plans,
      plan_days,
      plan_recipes,
      plan_items,
    },
    now,
    missing,
  );
  return { file, images };
}

/** Saves the zip through the browser's download (on iOS, the share sheet). */
export function downloadExport({ file, images }: LoadedExport, now = new Date()): void {
  const blob = new Blob([packExport(file, images) as Uint8Array<ArrayBuffer>], {
    type: 'application/zip',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = exportFileName(now);
  document.body.append(link);
  link.click();
  link.remove();
  // Revoke after the click has been handled; revoking immediately can cancel it in Safari.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
