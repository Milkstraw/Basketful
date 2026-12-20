// Copying an imported recipe's image into storage (spec 4.4a). Runs after the
// recipe is saved, and never fails the save: on any error the recipe keeps
// image_path null, shows the placeholder, and can retry from image_source_url.
import { useQuery } from '@tanstack/react-query';
import { resizeToJpeg } from '@/lib/images/resize';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import { postFunction } from './importApi';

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
    const res = await postFunction('fetch-image', { url: imageUrl });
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
    reportError(error, { event: 'copy_recipe_image', recipe_id: recipeId, code: 'E1222' });
    return null;
  }
}

const WEEK_SECONDS = 7 * 24 * 60 * 60;

/**
 * A signed URL for a stored recipe image (spec 4.4a "Serving images"): the
 * bucket is private, URLs last 7 days, and the query cache keeps one per
 * image_path for a little under that so a cached URL never expires in use.
 * ponytail: the cache is in memory, so a reload asks again; persist the
 * query cache if that round trip ever matters.
 */
export function useSignedImageUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['signed-image', path],
    enabled: !!path,
    staleTime: (WEEK_SECONDS - 60 * 60) * 1000,
    gcTime: WEEK_SECONDS * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(RECIPE_IMAGES_BUCKET)
        .createSignedUrl(path!, WEEK_SECONDS);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}
