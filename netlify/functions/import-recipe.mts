// P1-09: POST { url } with the user's Supabase JWT, get back the recipes found
// on the page (spec 4.4). Reads nothing from and writes nothing to the
// database; the client previews and saves, storing each recipe's snapshot in
// recipes.import_snapshot.
import { createClient } from '@supabase/supabase-js';
import { extractRecipes, type ExtractedRecipe } from './lib/extract/index';
import { logEvent, reportError } from './lib/report';
import { FetchError, safeFetch, type SafeFetchResult } from './lib/safe-fetch';

export interface ImportResponse {
  /** The URL after redirects; what the client stores as source_url. */
  url: string;
  /** Never empty. The first is the recipe to preview; a roundup page has more. */
  recipes: ExtractedRecipe[];
}

const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml', 'application/ld+json']);

const ERROR_STATUS: Record<FetchError['code'], number> = {
  bad_url: 400,
  blocked_host: 400,
  bad_content_type: 415,
  too_large: 413,
  too_many_redirects: 502,
  http_error: 502,
  network: 502,
  timeout: 504,
};

export interface Deps {
  /** Resolves to the user id for a valid JWT, or null. */
  getUserId: (jwt: string) => Promise<string | null>;
  fetchPage: (url: string) => Promise<SafeFetchResult>;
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
  return `<script type="application/ld+json">${text.replace(/<\//g, '<\\/')}</script>`;
}

export function createHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

    const jwt = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
    const userId = jwt ? await deps.getUserId(jwt) : null;
    if (!userId) return json(401, { error: 'unauthorized' });

    const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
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
        return json(ERROR_STATUS[error.code], {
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
  const url = Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    reportError(new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set'), {
      event: 'import_recipe',
      outcome: 'misconfigured',
    });
    return json(500, { error: 'misconfigured' });
  }
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return createHandler({
    // getUser verifies with the auth server, so legacy and asymmetric signing keys both work.
    getUserId: async (jwt) => (await admin.auth.getUser(jwt)).data.user?.id ?? null,
    fetchPage: (pageUrl) =>
      safeFetch(pageUrl, {
        maxBytes: 2 * 1024 * 1024,
        timeoutMs: 8000,
        acceptContentType: (type) => HTML_TYPES.has(type),
        headers: { accept: 'text/html,application/xhtml+xml,application/ld+json;q=0.9,*/*;q=0.5' },
      }),
  })(req);
};
