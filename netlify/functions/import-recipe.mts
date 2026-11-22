// P1-09: POST { url } with the user's Supabase JWT, get back the recipes found
// on the page (spec 4.4). Reads nothing from and writes nothing to the
// database; the client previews and saves, storing each recipe's snapshot in
// recipes.import_snapshot.
//
// #99: POST { text, url? } instead for a recipe the person pasted because the
// site blocks us. Nothing is fetched; url is only the source link they typed.
import {
  authenticateRequest,
  supabaseUserLookup,
  unauthorized,
  type Authenticate,
} from './lib/auth';
import { extractRecipes, jsonLdAsHtml, type ExtractedRecipe } from './lib/extract/index';
import { extractFromText } from './lib/extract/text';
import { supabaseImportAllowance, type ImportAllowed } from './lib/plan';
import { logEvent, reportError } from './lib/report';
import { FETCH_ERROR_STATUS, FetchError, safeFetch, type SafeFetchResult } from './lib/safe-fetch';

export interface ImportResponse {
  /** The URL after redirects; what the client stores as source_url. Null for a paste with no link. */
  url: string | null;
  /** Never empty. The first is the recipe to preview; a roundup page has more. */
  recipes: ExtractedRecipe[];
}

/** The same cap as a fetched page. */
export const MAX_TEXT_BYTES = 2 * 1024 * 1024;

const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml', 'application/ld+json']);

export interface Deps {
  authenticate: Authenticate;
  fetchPage: (url: string) => Promise<SafeFetchResult>;
  /** #146: false once a free household has used this month's imports. */
  importAllowed: ImportAllowed;
}

const json = (status: number, body: unknown) => Response.json(body, { status });

/** The body as text, in the charset the server declared (UTF-8 when absent or unknown). */
export function decodeBody(page: SafeFetchResult): string {
  const charset = /charset\s*=\s*"?([\w.:-]+)/i.exec(page.contentType)?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(page.body);
  } catch {
    return new TextDecoder('utf-8').decode(page.body);
  }
}

function pageHtml(page: SafeFetchResult): string {
  const text = decodeBody(page);
  if (!page.contentType.toLowerCase().includes('ld+json')) return text;
  // A bare JSON-LD document goes through the same extractor as a page's script block.
  return jsonLdAsHtml(text);
}

function pasted(body: { url?: unknown; text?: unknown }): Response {
  const { text, url } = body;
  if (typeof text !== 'string' || !text.trim() || (url != null && typeof url !== 'string')) {
    return json(400, {
      error: 'bad_request',
      message: 'Body must be { "text": string, "url"?: string }',
    });
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) {
    return json(413, { error: 'text_too_large', message: 'Pasted text is over 2 MB' });
  }
  const link = url?.trim() || null;
  let host: string | undefined;
  try {
    host = link ? new URL(link).host : undefined;
  } catch {
    // Only a label for the log.
  }
  const recipes = extractFromText(text, link);
  logEvent('import_recipe', {
    outcome: 'ok',
    mode: 'paste',
    host,
    confidence: recipes[0]?.confidence,
    source: recipes[0]?.source,
    count: recipes.length,
  });
  return json(200, { url: link, recipes } satisfies ImportResponse);
}

export function createHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    const auth = await authenticateRequest(req, deps.authenticate);
    if ('failure' in auth) return unauthorized('import_recipe', auth.failure);
    const body = (await req.json().catch(() => null)) as { url?: unknown; text?: unknown } | null;
    const link = typeof body?.url === 'string' && body.url.trim() ? body.url.trim() : null;
    if (!(await deps.importAllowed(auth.userId, link))) {
      logEvent('import_recipe', { outcome: 'import_limit' });
      return json(402, { error: 'import_limit' });
    }
    if (typeof body === 'object' && body !== null && 'text' in body) return pasted(body);
    if (typeof body?.url !== 'string' || !body.url.trim()) {
      return json(400, { error: 'bad_request', message: 'Body must be { "url": string }' });
    }

    const startedAt = Date.now();
    let host: string | undefined;
    try {
      host = new URL(body.url.trim()).host;
    } catch {
      // safeFetch reports the bad URL.
    }
    try {
      const page = await deps.fetchPage(body.url.trim());
      const recipes = extractRecipes(pageHtml(page), page.url);
      logEvent('import_recipe', {
        outcome: 'ok',
        host,
        confidence: recipes[0]?.confidence,
        source: recipes[0]?.source,
        count: recipes.length,
        duration_ms: Date.now() - startedAt,
      });
      return json(200, { url: page.url, recipes } satisfies ImportResponse);
    } catch (error) {
      if (error instanceof FetchError) {
        logEvent('import_recipe', {
          outcome: error.code,
          host,
          status: error.status,
          duration_ms: Date.now() - startedAt,
        });
        return json(FETCH_ERROR_STATUS[error.code], {
          error: error.code,
          message: error.message,
          ...(error.status ? { status: error.status } : {}),
        });
      }
      reportError(error, { event: 'import_recipe', host });
      return json(500, { error: 'internal', message: 'Import failed' });
    }
  };
}

export default async (req: Request) => {
  const authenticate = supabaseUserLookup('import_recipe');
  if (!authenticate) return json(500, { error: 'misconfigured' });
  return createHandler({
    authenticate,
    importAllowed: supabaseImportAllowance('import_recipe'),
    fetchPage: (pageUrl) =>
      safeFetch(pageUrl, {
        maxBytes: 2 * 1024 * 1024,
        timeoutMs: 8000,
        acceptContentType: (type) => HTML_TYPES.has(type),
        headers: { accept: 'text/html,application/xhtml+xml,application/ld+json;q=0.9,*/*;q=0.5' },
      }),
  })(req);
};
