// P1-10: POST { url } with the user's Supabase JWT, get back the image bytes
// (spec 4.4a). The browser resizes and uploads them to storage itself; this
// function only exists so the image arrives same-origin (no canvas taint) and
// under the same fetch safety rules as a page import.
import {
  authenticateRequest,
  supabaseUserLookup,
  unauthorized,
  type Authenticate,
} from './lib/auth';
import { logEvent, reportError } from './lib/report';
import { FETCH_ERROR_STATUS, FetchError, safeFetch, type SafeFetchResult } from './lib/safe-fetch';

export interface Deps {
  authenticate: Authenticate;
  fetchImage: (url: string) => Promise<SafeFetchResult>;
}

const json = (status: number, body: unknown) => Response.json(body, { status });

/** image/* except SVG: an SVG is a document, not pixels, and the bucket takes raster types only. */
export function isRasterImage(mediaType: string): boolean {
  return mediaType.startsWith('image/') && mediaType !== 'image/svg+xml';
}

export function createHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    const auth = await authenticateRequest(req, deps.authenticate);
    if ('failure' in auth) return unauthorized('fetch_image', auth.failure);

    const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
    if (typeof body?.url !== 'string' || !body.url.trim()) {
      return json(400, { error: 'bad_request', message: 'Body must be { "url": string }' });
    }

    const startedAt = Date.now();
    try {
      const image = await deps.fetchImage(body.url.trim());
      logEvent('fetch_image', {
        outcome: 'ok',
        host: new URL(image.url).host,
        bytes: image.body.length,
        duration_ms: Date.now() - startedAt,
      });
      // A stream, not a buffer: Netlify caps buffered responses at 6 MB after
      // base64 (about 4.5 MB of binary), below the 5 MB image cap.
      return new Response(new Blob([new Uint8Array(image.body)]).stream(), {
        status: 200,
        headers: {
          'content-type': image.contentType.split(';')[0]!.trim(),
          'content-length': String(image.body.length),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch (error) {
      if (error instanceof FetchError) {
        logEvent('fetch_image', {
          outcome: error.code,
          status: error.status,
          duration_ms: Date.now() - startedAt,
        });
        return json(FETCH_ERROR_STATUS[error.code], {
          error: error.code,
          message: error.message,
          ...(error.status ? { status: error.status } : {}),
        });
      }
      reportError(error, { event: 'fetch_image' });
      return json(500, { error: 'internal', message: 'Image fetch failed' });
    }
  };
}

export default async (req: Request) => {
  const authenticate = supabaseUserLookup('fetch_image');
  if (!authenticate) return json(500, { error: 'misconfigured' });
  return createHandler({
    authenticate,
    fetchImage: (url) =>
      safeFetch(url, {
        maxBytes: 5 * 1024 * 1024,
        timeoutMs: 8000,
        acceptContentType: isRasterImage,
        headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' },
      }),
  })(req);
};
