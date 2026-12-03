// URL import from the browser (spec 4.4): the import-recipe and
// reimport-recipe functions, and the dedupe lookup. #99: pasted text goes to
// the same import-recipe function.
import { supabase } from '@/lib/supabase';
import type { ExtractedRecipe } from '../../../netlify/functions/lib/extract/types';

export type { ExtractedRecipe };

export interface ImportResult {
  /** The page's URL after redirects, or the source link typed with a paste; null for a paste without one. */
  url: string | null;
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

const call = (name: string, token: string, body: unknown) =>
  fetch(`/.netlify/functions/${name}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * POST JSON to a Netlify function with the signed-in user's JWT.
 *
 * A token whose session is gone server-side still passes PostgREST, which
 * checks only the signature, so the app keeps working while every function
 * call is refused (`no_session`). One refresh tells the two apart: it succeeds
 * for a live session and the call is retried, and when it fails the session
 * really is over, so the app signs out rather than telling a signed-in-looking
 * reader to sign in again.
 */
export async function postFunction(name: string, body: unknown): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new FunctionError(401, 'no_session');
  let res = await call(name, token, body);
  if (res.status === 401) {
    const refreshed = (await supabase.auth.refreshSession()).data.session?.access_token;
    if (refreshed) res = await call(name, refreshed, body);
    else await supabase.auth.signOut({ scope: 'local' });
  }
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))) as { error?: string; status?: number };
    throw new FunctionError(res.status, detail.error ?? 'unknown', detail.status);
  }
  return res;
}

export async function importRecipe(url: string): Promise<ImportResult> {
  return (await postFunction('import-recipe', { url })).json();
}

/** #99: read pasted text. Nothing is fetched; link is only the source the person typed. */
export async function importText(text: string, link: string | null): Promise<ImportResult> {
  return (await postFunction('import-recipe', { text, ...(link ? { url: link } : {}) })).json();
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
    case 'text_too_large':
      return 'That text is too long to read.';
    case 'timeout':
      return 'The site took too long to answer.';
    case 'http_error':
      return error.siteStatus === 403 || error.siteStatus === 401
        ? 'The site refused the request. Paste the recipe text instead, or add it by hand.'
        : `The site answered with an error${error.siteStatus ? ` (${error.siteStatus})` : ''}.`;
    case 'no_session':
    case 'unauthorized':
      return 'Your session expired. Sign in again.';
    case 'import_limit':
      return 'This month’s imports on the free plan are used. See Settings > Plan.';
    case 'no_household':
      return 'Your account is not in a household yet, so it cannot import recipes.';
    case 'misconfigured':
      return 'The import service is not set up. Its Supabase keys need checking.';
    default:
      return 'The import failed. Try again or add the recipe by hand.';
  }
}

/** #99: errors where the site is the problem, so pasting the page's text can get round it. */
export function canPasteInstead(error: unknown): boolean {
  return (
    error instanceof FunctionError &&
    ['http_error', 'timeout', 'too_large', 'bad_content_type'].includes(error.code)
  );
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
