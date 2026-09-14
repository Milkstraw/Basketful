// URL import from the browser (spec 4.4): the import-recipe and
// reimport-recipe functions, and the dedupe lookup.
import { supabase } from '@/lib/supabase';
import type { ExtractedRecipe } from '../../../netlify/functions/lib/extract/types';

export type { ExtractedRecipe };

export interface ImportResult {
  url: string;
  recipes: ExtractedRecipe[];
}

/** A function call that answered with an error body. */
export class FunctionError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly code: string,
    /** The recipe site's own status, when the site refused (403, 404). */
    readonly siteStatus?: number,
  ) {
    super(`${httpStatus} ${code}${siteStatus ? ` (site ${siteStatus})` : ''}`);
    this.name = 'FunctionError';
  }
}

/** POST JSON to a Netlify function with the signed-in user's JWT. */
export async function postFunction(name: string, body: unknown): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new FunctionError(401, 'unauthorized');
  const res = await fetch(`/.netlify/functions/${name}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))) as { error?: string; status?: number };
    throw new FunctionError(res.status, detail.error ?? 'unknown', detail.status);
  }
  return res;
}

export async function importRecipe(url: string): Promise<ImportResult> {
  return (await postFunction('import-recipe', { url })).json();
}

export async function reimportRecipe(payload: {
  recipeId: string;
  version: Record<string, unknown>;
  ingredients: unknown[];
  recipe: Record<string, unknown>;
}): Promise<void> {
  await postFunction('reimport-recipe', payload);
}

/** What to tell the user when an import fails. */
export function importErrorMessage(error: unknown): string {
  if (!(error instanceof FunctionError)) return 'Could not reach the import service. Try again.';
  switch (error.code) {
    case 'bad_url':
    case 'bad_request':
      return 'That does not look like a web link.';
    case 'blocked_host':
      return 'That link points to a private address, so it cannot be imported.';
    case 'bad_content_type':
      return 'That link is not a web page.';
    case 'too_large':
      return 'That page is too large to import.';
    case 'timeout':
      return 'The site took too long to answer.';
    case 'http_error':
      return error.siteStatus === 403 || error.siteStatus === 401
        ? 'The site refused the request. Add this recipe by hand.'
        : `The site answered with an error${error.siteStatus ? ` (${error.siteStatus})` : ''}.`;
    case 'unauthorized':
      return 'Your session expired. Sign in again.';
    default:
      return 'The import failed. Try again or add the recipe by hand.';
  }
}

export interface ExistingRecipe {
  id: string;
  title: string;
}

/** A household recipe already saved from any of these normalized URLs. */
export async function findExistingRecipe(
  householdId: string,
  normalizedUrls: string[],
): Promise<ExistingRecipe | null> {
  if (!normalizedUrls.length) return null;
  const { data, error } = await supabase
    .from('recipes')
    .select('id, recipe_versions!inner(title)')
    .eq('household_id', householdId)
    .eq('recipe_versions.kind', 'original')
    .in('source_url_normalized', normalizedUrls)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const versions = data.recipe_versions as unknown as { title: string }[] | { title: string };
  const title = Array.isArray(versions) ? versions[0]?.title : versions.title;
  return { id: data.id, title: title ?? 'Untitled' };
}
