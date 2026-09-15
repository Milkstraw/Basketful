// "Import from export" (spec 4.10): restores an export into an empty
// household. Order: upload images, then one import_household RPC that writes
// every table, so the database never points at an object that is not there.
// Images that fail to upload are left out (image_path null) and reported;
// if the RPC fails, the objects this import created are removed again.
import { importImageUploads, importPayload, type ExportArchive } from '@/lib/export';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import { RECIPE_IMAGES_BUCKET } from '@/features/recipes/images';
import type { Json } from '@/types/database';

/** Empty = no recipes, no plans, no household tags (the RPC checks the same). */
export async function householdIsEmpty(householdId: string): Promise<boolean> {
  const counts = await Promise.all(
    (['recipes', 'plans', 'tags'] as const).map((table) =>
      supabase
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('household_id', householdId),
    ),
  );
  for (const { error } of counts) if (error) throw error;
  return counts.every(({ count }) => count === 0);
}

export interface ImportResult {
  counts: Record<string, number>;
  failedImages: number;
}

export async function importHousehold(
  householdId: string,
  archive: ExportArchive,
): Promise<ImportResult> {
  const uploaded = new Set<string>();
  const created: string[] = [];
  let failedImages = 0;

  // ponytail: one upload at a time; a few hundred small JPEGs is a minute at worst.
  for (const upload of importImageUploads(archive, householdId)) {
    const { error } = await supabase.storage
      .from(RECIPE_IMAGES_BUCKET)
      .upload(upload.path, upload.bytes, { contentType: upload.contentType });
    if (!error) {
      uploaded.add(upload.entry);
      created.push(upload.path);
    } else if (/exists|duplicate/i.test(error.message)) {
      // Left by an earlier attempt at this same import: the object is there.
      uploaded.add(upload.entry);
    } else {
      failedImages += 1;
      reportError(error, { event: 'import_image_upload' });
    }
  }

  const { data, error } = await supabase.rpc('import_household', {
    p_household_id: householdId,
    p_data: importPayload(archive.file, uploaded) as unknown as Json,
  });
  if (error) {
    if (created.length) {
      const removed = await supabase.storage.from(RECIPE_IMAGES_BUCKET).remove(created);
      if (removed.error) reportError(removed.error, { event: 'import_image_cleanup' });
    }
    throw error;
  }
  return { counts: data as Record<string, number>, failedImages };
}
