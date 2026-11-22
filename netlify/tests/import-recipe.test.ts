// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import {
  createHandler,
  decodeBody,
  MAX_TEXT_BYTES,
  type Deps,
} from '../functions/import-recipe.mts';
import { FetchError, type SafeFetchResult } from '../functions/lib/safe-fetch';

const page = (body: string, contentType = 'text/html; charset=utf-8'): SafeFetchResult => ({
  url: 'https://example.com/soup',
  status: 200,
  contentType,
  body: Buffer.from(body),
});

function handler(overrides: Partial<Deps> = {}) {
  const deps: Deps = {
    authenticate: async (jwt) =>
      jwt === 'good'
        ? { userId: 'user-1' }
        : jwt === 'no-household'
          ? { failure: 'no_household' }
          : { failure: 'no_session' },
    fetchPage: vi.fn(async () =>
      page(
        '<script type="application/ld+json">{"@type":"Recipe","name":"Soup","recipeIngredient":["1 cup stock"]}</script>',
      ),
    ),
    importAllowed: async () => true,
    ...overrides,
  };
  return { deps, run: createHandler(deps) };
}

const post = (body: unknown, token: string | null = 'good') =>
  new Request('https://basketful.netlify.app/.netlify/functions/import-recipe', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });

describe('import-recipe', () => {
  test('#146: refuses a household with no imports left, before fetching or reading text', async () => {
    const importAllowed = vi.fn(async () => false);
    const { deps, run } = handler({ importAllowed });
    const byLink = await run(post({ url: 'https://example.com/soup' }));
    expect(byLink.status).toBe(402);
    expect(await byLink.json()).toEqual({ error: 'import_limit' });
    expect((await run(post({ text: 'Soup, 1 cup stock' }))).status).toBe(402);
    // The link goes to the check so a re-import of a recipe already in the
    // library is let through; pasted text without a link has none.
    expect(importAllowed).toHaveBeenNthCalledWith(1, 'user-1', 'https://example.com/soup');
    expect(importAllowed).toHaveBeenNthCalledWith(2, 'user-1', null);
    expect(deps.fetchPage).not.toHaveBeenCalled();
  });

  test('rejects a request without a JWT, and with an invalid one, before fetching', async () => {
    const { deps, run } = handler();
    expect((await run(post({ url: 'https://example.com' }, null))).status).toBe(401);
    expect((await run(post({ url: 'https://example.com' }, 'forged'))).status).toBe(401);
    expect(deps.fetchPage).not.toHaveBeenCalled();
  });

  // The three refusals read the same to the eye and have nothing in common to
  // fix, so each one names itself rather than sharing one "unauthorized".
  test('names why it refused: no session, or an account with no household', async () => {
    const { run } = handler();
    const body = async (token: string | null) =>
      (await (await run(post({ url: 'https://example.com' }, token))).json()) as {
        error: string;
      };
    expect((await body(null)).error).toBe('no_session');
    expect((await body('forged')).error).toBe('no_session');
    expect((await body('no-household')).error).toBe('no_household');
  });

  test('POST only, and the body needs a url', async () => {
    const { run } = handler();
    expect((await run(new Request('https://x.test/', { method: 'GET' }))).status).toBe(405);
    expect((await run(post({}))).status).toBe(400);
    expect((await run(post({ url: 42 }))).status).toBe(400);
  });

  test('returns the final URL and the recipes, each carrying its snapshot', async () => {
    const res = await handler().run(post({ url: 'https://example.com/soup?utm_source=x' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.url).toBe('https://example.com/soup');
    expect(body.recipes[0]).toMatchObject({
      confidence: 'high',
      title: 'Soup',
      notes: null,
      snapshot: { '@type': 'Recipe', name: 'Soup' },
    });
  });

  test('a page with no recipe still answers 200 with confidence none', async () => {
    const { run } = handler({ fetchPage: async () => page('<title>Blog</title><p>hi</p>') });
    const body = await (await run(post({ url: 'https://example.com/' }))).json();
    expect(body.recipes).toEqual([expect.objectContaining({ confidence: 'none', title: 'Blog' })]);
  });

  test('a bare application/ld+json document is extracted', async () => {
    const { run } = handler({
      fetchPage: async () =>
        page(
          '{"@type":"Recipe","name":"Soup","recipeIngredient":["salt </script>","pepper"]}',
          'application/ld+json',
        ),
    });
    const body = await (await run(post({ url: 'https://example.com/r.json' }))).json();
    expect(body.recipes[0]).toMatchObject({ source: 'jsonld', title: 'Soup' });
    // A "</script>" inside the JSON does not end the wrapper early.
    expect(body.recipes[0].ingredients).toHaveLength(2);
  });

  test.each([
    [new FetchError('blocked_host', 'private'), 400],
    [new FetchError('bad_url', 'bad'), 400],
    [new FetchError('bad_content_type', 'pdf'), 415],
    [new FetchError('too_large', 'big'), 413],
    [new FetchError('timeout', 'slow'), 504],
    [new FetchError('http_error', 'The site answered 403', 403), 502],
  ])('%s maps to %i', async (error, status) => {
    const { run } = handler({ fetchPage: async () => Promise.reject(error) });
    const res = await run(post({ url: 'http://10.0.0.1/' }));
    expect(res.status).toBe(status);
    expect((await res.json()).error).toBe(error.code);
  });
});

describe('import-recipe with pasted text (#99)', () => {
  test('reads the text and never fetches, returning the typed link as the url', async () => {
    const { deps, run } = handler();
    const res = await run(
      post({
        text: 'Soup\nIngredients\n1 cup stock\nInstructions\nHeat.',
        url: ' https://blocked.example.com/soup ',
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.url).toBe('https://blocked.example.com/soup');
    expect(body.recipes[0]).toMatchObject({
      confidence: 'low',
      title: 'Soup',
      ingredients: ['1 cup stock'],
    });
    expect(deps.fetchPage).not.toHaveBeenCalled();
  });

  test('no link is a null url', async () => {
    const body = await (await handler().run(post({ text: 'Soup\nIngredients\nsalt' }))).json();
    expect(body.url).toBeNull();
  });

  test('needs a JWT like a link import', async () => {
    const { run } = handler();
    expect((await run(post({ text: 'Soup' }, null))).status).toBe(401);
  });

  test('empty text, a non-string link, or a body that is not an object is a bad request', async () => {
    const { run } = handler();
    expect((await run(post('hello'))).status).toBe(400);
    expect((await run(post(5))).status).toBe(400);
    expect((await run(post({ text: '  ' }))).status).toBe(400);
    expect((await run(post({ text: 42 }))).status).toBe(400);
    expect((await run(post({ text: 'Soup', url: 42 }))).status).toBe(400);
  });

  test('text over 2 MB is refused', async () => {
    const res = await handler().run(post({ text: 'é'.repeat(MAX_TEXT_BYTES / 2 + 1) }));
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe('text_too_large');
  });
});

test('decodeBody honors the declared charset', () => {
  const latin1 = {
    ...page(''),
    contentType: 'text/html; charset=ISO-8859-1',
    body: Buffer.from([0x63, 0x61, 0x66, 0xe9]),
  };
  expect(decodeBody(latin1)).toBe('café');
  expect(decodeBody({ ...latin1, contentType: 'text/html; charset=bogus' })).toBe('caf�');
});
