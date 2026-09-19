// P3-03 / spec 4.4a "Photo upload for manual recipes": upload a phone photo
// (or replace/remove the existing one) directly to the household's storage
// prefix. Unlike the import copy (images.ts), which reuses one deterministic
// path per recipe, a replace here uploads to a fresh path first, so a signed
// URL cached (by path) from before the replace never shows the new photo as
// the old one, then deletes the old object; that delete is logged but never
// fails the replace, and the recipe is never left pointing at a path that
// was already removed.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { randomId } from '@/lib/id';
import { resizeToJpeg } from '@/lib/images/resize';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import { recipeKey } from './detailApi';
import { RECIPE_IMAGES_BUCKET } from './images';

function newPhotoPath(householdId: string, recipeId: string): string {
  return `${householdId}/${recipeId}-${randomId()}.jpg`;
}

export interface UploadPhotoInput {
  householdId: string;
  recipeId: string;
  file: Blob;
  /** The recipe's current image_path, removed once the new one is in place. */
  previousPath: string | null;
}

/** Resizes, uploads to a new path, points the recipe at it, then removes the old object. */
export async function uploadRecipePhoto({
  householdId,
  recipeId,
  file,
  previousPath,
}: UploadPhotoInput): Promise<string> {
  const jpeg = await resizeToJpeg(file);
  const path = newPhotoPath(householdId, recipeId);
  const upload = await supabase.storage
    .from(RECIPE_IMAGES_BUCKET)
    .upload(path, jpeg, { contentType: 'image/jpeg' });
  if (upload.error) throw upload.error;

  const update = await supabase.from('recipes').update({ image_path: path }).eq('id', recipeId);
  if (update.error) {
    // Roll back the orphaned upload; the recipe still points at previousPath.
    await supabase.storage
      .from(RECIPE_IMAGES_BUCKET)
      .remove([path])
      .catch(() => {});
    throw update.error;
  }

  if (previousPath) {
    const remove = await supabase.storage.from(RECIPE_IMAGES_BUCKET).remove([previousPath]);
    if (remove.error) {
      reportError(remove.error, { event: 'remove_old_recipe_photo', recipe_id: recipeId });
    }
  }
  return path;
}

/** Clears image_path first, then deletes the object; the delete failing is non-fatal. */
export async function removeRecipePhoto(recipeId: string, path: string): Promise<void> {
  const update = await supabase.from('recipes').update({ image_path: null }).eq('id', recipeId);
  if (update.error) throw update.error;
  const remove = await supabase.storage.from(RECIPE_IMAGES_BUCKET).remove([path]);
  if (remove.error)
    reportError(remove.error, { event: 'remove_recipe_photo', recipe_id: recipeId });
}

export function useUploadRecipePhoto(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadRecipePhoto,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: recipeKey(recipeId) }),
  });
}

export function useRemoveRecipePhoto(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => removeRecipePhoto(recipeId, path),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: recipeKey(recipeId) }),
  });
}
