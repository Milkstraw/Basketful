// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { createHandler, isRasterImage, type Deps } from '../functions/fetch-image.mts';
import { FetchError } from '../functions/lib/safe-fetch';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function handler(overrides: Partial<Deps> = {}) {
  const deps: Deps = {
    authenticate: async (jwt) =>
      jwt === 'good'
        ? { userId: 'user-1' }
        : jwt === 'no-household'
          ? { failure: 'no_household' }
          : { failure: 'no_session' },
    fetchImage: vi.fn(async (url: string) => ({
      url,
      status: 200,
      contentType: 'image/png',
      body: PNG,
    })),
    ...overrides,
  };
  return { deps, run: createHandler(deps) };
}

const post = (body: unknown, token: string | null = 'good') =>
  new Request('https://basketful.netlify.app/.netlify/functions/fetch-image', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });

// Spec section 10, fetch-image cases (the client half is in src/features/recipes/images.test.ts).
describe('spec section 10', () => {
  test('rejects a request without a valid JWT', async () => {
    const { deps, run } = handler();
    expect((await run(post({ url: 'https://cdn.example.com/a.png' }, null))).status).toBe(401);
    expect((await run(post({ url: 'https://cdn.example.com/a.png' }, 'forged'))).status).toBe(401);
    expect(deps.fetchImage).not.toHaveBeenCalled();
  });

  test('rejects a non-image content type', async () => {
    expect(isRasterImage('text/html')).toBe(false);
    const { run } = handler({
      fetchImage: async () => Promise.reject(new FetchError('bad_content_type', 'text/html')),
    });
    const res = await run(post({ url: 'https://example.com/not-an-image' }));
    expect(res.status).toBe(415);
    expect(await res.json()).toMatchObject({ error: 'bad_content_type' });
  });

  test('a 403 from the image host returns an error carrying that status', async () => {
    const { run } = handler({
      fetchImage: async () =>
        Promise.reject(new FetchError('http_error', 'The site answered 403', 403)),
    });
    const res = await run(post({ url: 'https://cdn.example.com/a.jpg' }));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: 'http_error', status: 403 });
  });
});

describe('fetch-image', () => {
  test('returns the bytes with their media type', async () => {
    const res = await handler().run(post({ url: 'https://cdn.example.com/a.png' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
  });

  test('image/* only, and not SVG', () => {
    expect(isRasterImage('image/jpeg')).toBe(true);
    expect(isRasterImage('image/webp')).toBe(true);
    expect(isRasterImage('image/svg+xml')).toBe(false);
    expect(isRasterImage('application/octet-stream')).toBe(false);
  });

  test('POST with a url only', async () => {
    const { run } = handler();
    expect((await run(new Request('https://x.test/', { method: 'GET' }))).status).toBe(405);
    expect((await run(post({ nope: 1 }))).status).toBe(400);
  });

  test('a private address maps to 400', async () => {
    const { run } = handler({
      fetchImage: async () => Promise.reject(new FetchError('blocked_host', 'private')),
    });
    expect((await run(post({ url: 'http://169.254.169.254/latest' }))).status).toBe(400);
  });
});
