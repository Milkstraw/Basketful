// P3-01: the service worker itself (public/sw.js) is a classic script, not
// an ES module, so it can't be imported like ordinary source. This loads its
// actual text and evaluates it against stub globals to exercise the routing
// rule that must never regress: Supabase and Netlify functions requests are
// never intercepted. Mirrors the file-reading approach in pwa.test.ts.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

const source = readFileSync(resolve('public/sw.js'), 'utf8');

function loadIsExcluded(): (url: URL) => boolean {
  const stubSelf = { addEventListener: () => {} };
  const stubCaches = { open: async () => {}, match: async () => {}, keys: async () => [] };
  const factory = new Function('self', 'caches', `${source}\nreturn isExcluded;`);
  return factory(stubSelf, stubCaches) as (url: URL) => boolean;
}

describe('service worker request routing (public/sw.js)', () => {
  const isExcluded = loadIsExcluded();

  test('never intercepts *.supabase.co', () => {
    expect(isExcluded(new URL('https://abcxyz.supabase.co/rest/v1/plan_items'))).toBe(true);
  });

  test('never intercepts the local Supabase stack on 127.0.0.1:54321', () => {
    expect(isExcluded(new URL('http://127.0.0.1:54321/rest/v1/plan_items'))).toBe(true);
  });

  test('never intercepts /.netlify/functions/*', () => {
    expect(isExcluded(new URL('https://basketful.app/.netlify/functions/import-recipe'))).toBe(
      true,
    );
  });

  // REL-04: the build a running app compares itself against must be live.
  test('never intercepts /version.json', () => {
    expect(isExcluded(new URL('https://basketful.app/version.json'))).toBe(true);
  });

  test('does not exclude the app shell itself', () => {
    expect(isExcluded(new URL('https://basketful.app/assets/index-abc123.js'))).toBe(false);
    expect(isExcluded(new URL('https://basketful.app/'))).toBe(false);
  });

  test('does not exclude a lookalike host that merely contains "supabase"', () => {
    // Guards against a naive substring check matching an attacker-controlled host.
    expect(isExcluded(new URL('https://supabase.co.evil.example/x'))).toBe(false);
  });
});

test('a successful navigation refreshes the cached shell', async () => {
  const listeners: Record<string, (event: unknown) => void> = {};
  const put = vi.fn();
  const stubSelf = {
    location: { origin: 'https://basketful.app' },
    addEventListener: (type: string, fn: (event: unknown) => void) => (listeners[type] = fn),
  };
  const stubCaches = { open: async () => ({ put }), match: async () => undefined };
  const stubFetch = async () => new Response('<html>new deploy</html>');
  new Function('self', 'caches', 'fetch', source)(stubSelf, stubCaches, stubFetch);

  let responded: Promise<Response> | undefined;
  listeners.fetch!({
    request: { method: 'GET', url: 'https://basketful.app/plan', mode: 'navigate' },
    respondWith: (p: Promise<Response>) => (responded = p),
  });
  expect(await (await responded!).text()).toBe('<html>new deploy</html>');
  await vi.waitFor(() => expect(put).toHaveBeenCalledWith('/index.html', expect.any(Response)));
});
