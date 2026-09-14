import { afterEach, describe, expect, test, vi } from 'vitest';
import { formatLogLine, isSecretKey, redact, reportError, serializeError } from './report';

describe('isSecretKey', () => {
  test('flags secrets whatever the casing or separator', () => {
    for (const key of [
      'password',
      'accessToken',
      'access_token',
      'refresh_token',
      'Authorization',
      'apiKey',
      'SUPABASE_SERVICE_ROLE_KEY',
      'serviceRoleKey',
      'cookie',
      'VITE_SENTRY_DSN',
    ]) {
      expect(isSecretKey(key), key).toBe(true);
    }
  });

  test('leaves fields that merely contain "key" or "auth" alone', () => {
    // queryKey and mutationKey are logged on every failed query; redacting them
    // would throw away the only thing that says which query failed.
    for (const key of ['queryKey', 'mutationKey', 'author', 'keyboard', 'monkey', 'authored_at']) {
      expect(isSecretKey(key), key).toBe(false);
    }
  });
});

describe('redact', () => {
  test('replaces secret fields but keeps the rest', () => {
    expect(redact({ url: 'https://example.com/r/1', apiKey: 'sk-live-123', servings: 4 })).toEqual({
      url: 'https://example.com/r/1',
      apiKey: '[redacted]',
      servings: 4,
    });
  });

  test('replaces a JWT wherever it appears in a string', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc-def';
    expect(redact(`Bearer ${jwt} failed`)).toBe('Bearer [redacted] failed');
  });

  test('replaces secret query parameters in a url', () => {
    const out = redact('https://db.supabase.co/rest/v1/households?select=id&apikey=sk-live-123');
    expect(out).toContain('select=id');
    expect(out).not.toContain('sk-live-123');
  });

  test('recurses into arrays and nested objects', () => {
    expect(redact({ items: [{ token: 'abc', name: 'flour' }] })).toEqual({
      items: [{ token: '[redacted]', name: 'flour' }],
    });
  });

  test('terminates on a cycle and stays serializable', () => {
    const cyclic: Record<string, unknown> = { name: 'loop' };
    cyclic.self = cyclic;
    expect(() => JSON.stringify(redact(cyclic))).not.toThrow();
  });

  test('leaves primitives as they are', () => {
    expect(redact(4)).toBe(4);
    expect(redact(null)).toBe(null);
    expect(redact(true)).toBe(true);
  });
});

describe('serializeError', () => {
  test('keeps name, message and stack of a real Error', () => {
    const error = new TypeError('bad input');
    const out = serializeError(error);
    expect(out.name).toBe('TypeError');
    expect(out.message).toBe('bad input');
    expect(out.stack).toContain('TypeError');
  });

  test('handles a Supabase-style plain object', () => {
    // PostgrestError and AuthError are plain objects, not Error instances.
    expect(
      serializeError({ name: 'PostgrestError', message: 'permission denied', code: '42501' }),
    ).toEqual({ name: 'PostgrestError', message: 'permission denied' });
  });

  test('handles strings and non-errors', () => {
    expect(serializeError('boom')).toEqual({ name: 'Error', message: 'boom' });
    expect(serializeError(undefined)).toEqual({ name: 'Error', message: 'undefined' });
  });

  test('redacts a secret that reached the message', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc-def';
    expect(serializeError(new Error(`rejected ${jwt}`)).message).toBe('rejected [redacted]');
  });
});

describe('formatLogLine', () => {
  test('is one parseable JSON object carrying level, release and time', () => {
    const line = formatLogLine('error', 'abc123', '2026-09-14T00:00:00.000Z', { scope: 'query' });
    expect(JSON.parse(line)).toEqual({
      level: 'error',
      release: 'abc123',
      time: '2026-09-14T00:00:00.000Z',
      scope: 'query',
    });
  });

  test('redacts the fields it is given', () => {
    const line = formatLogLine('error', 'dev', '2026-09-14T00:00:00.000Z', { apiKey: 'sk-1' });
    expect(JSON.parse(line)).toMatchObject({ apiKey: '[redacted]' });
  });
});

describe('reportError', () => {
  afterEach(() => vi.restoreAllMocks());

  test('writes one structured line with the error and the context', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    reportError(new Error('nope'), { scope: 'query', queryKey: ['household'] });
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = JSON.parse(spy.mock.calls[0]?.[0] as string) as Record<string, unknown>;
    expect(logged).toMatchObject({
      level: 'error',
      scope: 'query',
      queryKey: ['household'],
      error: { name: 'Error', message: 'nope' },
    });
  });

  test('survives an error with no context', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => reportError('plain string')).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
