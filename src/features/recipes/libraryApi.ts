// Library data (spec 4.1): every recipe once, with what filtering needs;
// server-side text search over search_text; one batch of signed thumbnail URLs.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/AuthProvider';
import { supabase } from '@/lib/supabase';
import { RECIPE_IMAGES_BUCKET } from './images';
import { toLibraryRecipe, toTsQuery, type LibraryRecipe, type LibraryRow } from './library';

export function useLibrary() {
  const session = useSession();
  const userId = session?.user.id;
  return useQuery({
    queryKey: ['recipes', 'library', userId],
    meta: { errorCode: 'E1211' },
    queryFn: async (): Promise<LibraryRecipe[]> => {
      const [recipes, prefs] = await Promise.all([
        supabase.from('recipes').select(
          `id, household_id, tint, image_path, is_favorite, is_archived, cooked_count, last_cooked_at,
           created_at, updated_at,
           versions:recipe_versions(id, kind, scope, scope_user_id, title, servings, prep_minutes,
             cook_minutes, ingredients:recipe_ingredients(name)),
           tags:recipe_tags(is_suppressed, tag:tags(family, slug, label))`,
        ),
        supabase.from('recipe_view_prefs').select('recipe_id, version_id'),
      ]);
      if (recipes.error) throw recipes.error;
      if (prefs.error) throw prefs.error;
      const prefMap = new Map(prefs.data.map((p) => [p.recipe_id, p.version_id]));
      return (recipes.data as unknown as LibraryRow[])
        .map((row) => toLibraryRecipe(row, prefMap, userId))
        .filter((r): r is LibraryRecipe => r !== null);
    },
  });
}

/** Ids matching the search box, or null when there is nothing to search for. */
export function useSearchIds(q: string) {
  const query = toTsQuery(q);
  return useQuery({
    queryKey: ['recipes', 'search', query],
    enabled: !!query,
    // Keep the last result on screen while the next keystroke's query runs.
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipes')
        .select('id')
        .filter('search_text', 'fts(simple)', query!);
      if (error) throw error;
      return new Set(data.map((r) => r.id));
    },
  });
}

const WEEK_SECONDS = 7 * 24 * 60 * 60;

/** Signed thumbnail URLs for every card in one call (spec 4.4a), cached for the week. */
export function useSignedImageUrls(paths: string[]) {
  const sorted = [...new Set(paths)].sort();
  return useQuery({
    queryKey: ['signed-images', sorted],
    enabled: sorted.length > 0,
    staleTime: (WEEK_SECONDS - 60 * 60) * 1000,
    gcTime: WEEK_SECONDS * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from(RECIPE_IMAGES_BUCKET)
        .createSignedUrls(sorted, WEEK_SECONDS);
      if (error) throw error;
      return new Map(data.filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl]));
    },
  });
}

export function useSetFavorite(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (favorite: boolean) => {
      const { error } = await supabase
        .from('recipes')
        .update({ is_favorite: favorite })
        .eq('id', recipeId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['recipes'] }),
  });
}
