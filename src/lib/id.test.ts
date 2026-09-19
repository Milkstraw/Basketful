import { afterEach, expect, test, vi } from 'vitest';
import { randomId } from './id';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

/** An insecure context: `crypto` is there, `randomUUID` is not. */
function insecureContext(extra: Partial<Crypto> = {}) {
  vi.stubGlobal('crypto', {
    getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    ...extra,
  });
}

test('uses crypto.randomUUID when the context allows it', () => {
  const randomUUID = vi.fn(() => '11111111-2222-4333-8444-555555555555');
  vi.stubGlobal('crypto', { ...globalThis.crypto, randomUUID });
  expect(randomId()).toBe('11111111-2222-4333-8444-555555555555');
  expect(randomUUID).toHaveBeenCalledOnce();
});

test('falls back to getRandomValues where randomUUID is missing', () => {
  insecureContext();
  expect(randomId()).toMatch(UUID_V4);
});

test('falls back again where crypto itself is unusable', () => {
  vi.stubGlobal('crypto', undefined);
  expect(randomId()).toMatch(UUID_V4);
});

test('does not repeat itself on either fallback', () => {
  insecureContext();
  const ids = new Set(Array.from({ length: 500 }, randomId));
  expect(ids.size).toBe(500);

  vi.stubGlobal('crypto', undefined);
  const mathIds = new Set(Array.from({ length: 500 }, randomId));
  expect(mathIds.size).toBe(500);
});
