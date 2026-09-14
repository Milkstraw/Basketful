// Reads everything spec 4.10 exports. RLS limits every table to the caller's
// household (and global tags), so "select all" is the household's data.
import { buildExport, exportFileName, type ExportFile, type ExportTables } from '@/lib/export';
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

export async function loadExport(householdId: string, now = new Date()): Promise<ExportFile> {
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

  return buildExport(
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
  );
}

/** Saves the file through the browser's download (on iOS, the share sheet). */
export function downloadExport(file: ExportFile, now = new Date()): void {
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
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
