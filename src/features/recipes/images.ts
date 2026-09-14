// Copying an imported recipe's image into storage (spec 4.4a). Runs after the
// recipe is saved, and never fails the save: on any error the recipe keeps
// image_path null, shows the placeholder, and can retry from image_source_url.
import { resizeToJpeg } from '@/lib/images/resize';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';

export const RECIPE_IMAGES_BUCKET = 'recipe-images';

export function recipeImagePath(householdId: string, recipeId: string): string {
  return `${householdId}/${recipeId}.jpg`;
}

export interface CopyImageInput {
  householdId: string;
  recipeId: string;
  /** The image URL chosen in the import preview. */
  imageUrl: string;
}

/** Fetches, resizes, uploads, and sets image_path. Resolves to the path, or null on failure. */
export async function copyRecipeImage({
  householdId,
  recipeId,
  imageUrl,
}: CopyImageInput): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error('Not signed in');

    const res = await fetch('/.netlify/functions/fetch-image', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ url: imageUrl }),
    });
    if (!res.ok) {
      const detail = (await res.json().catch(() => ({}))) as { error?: string; status?: number };
      throw new Error(
        `fetch-image ${res.status} ${detail.error ?? ''}${detail.status ? ` (site ${detail.status})` : ''}`.trim(),
      );
    }

    const jpeg = await resizeToJpeg(await res.blob());
    const path = recipeImagePath(householdId, recipeId);
    // upsert: Re-import and Retry overwrite the same object.
    const upload = await supabase.storage
      .from(RECIPE_IMAGES_BUCKET)
      .upload(path, jpeg, { contentType: 'image/jpeg', upsert: true });
    if (upload.error) throw upload.error;

    const update = await supabase
      .from('recipes')
      .update({ image_path: path, image_source_url: imageUrl })
      .eq('id', recipeId);
    if (update.error) throw update.error;
    return path;
  } catch (error) {
    reportError(error, { event: 'copy_recipe_image', recipe_id: recipeId });
    return null;
  }
}
