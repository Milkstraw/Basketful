import { afterEach, describe, expect, test, vi } from 'vitest';
import * as browser from '../../../src/lib/report';
import {
  formatLogLine,
  isSecretKey,
  logEvent,
  redact,
  reportError,
  serializeError,
} from './report';

describe('redact', () => {
  test('never lets the service-role key reach a line', () => {
    expect(redact({ SUPABASE_SERVICE_ROLE_KEY: 'sk-live-123', host: 'db.supabase.co' })).toEqual({
      SUPABASE_SERVICE_ROLE_KEY: '[redacted]',
      host: 'db.supabase.co',
    });
  });

  test('replaces the apikey parameter on a PostgREST url', () => {
    const out = redact('https://db.supabase.co/rest/v1/households?select=id&apikey=sk-live-123');
    expect(out).toContain('select=id');
    expect(out).not.toContain('sk-live-123');
  });

  test('terminates on a cycle and stays serializable', () => {
    const cyclic: Record<string, unknown> = { name: 'loop' };
    cyclic.self = cyclic;
    expect(() => JSON.stringify(redact(cyclic))).not.toThrow();
  });
});

describe('serializeError', () => {
  test('keeps name and message of a real Error', () => {
    expect(serializeError(new Error('boom'))).toMatchObject({ name: 'Error', message: 'boom' });
  });

  test('redacts a bearer token that reached the message', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc-def';
    expect(serializeError(new Error(`401 ${jwt}`)).message).toBe('401 [redacted]');
  });
});

describe('log output', () => {
  afterEach(() => vi.restoreAllMocks());

  test('logEvent writes one info line to stdout', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    logEvent('keepalive', { outcome: 'ok', status: 200, duration_ms: 42 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(spy.mock.calls[0]?.[0] as string)).toMatchObject({
      level: 'info',
      event: 'keepalive',
      outcome: 'ok',
      status: 200,
      duration_ms: 42,
    });
  });

  test('reportError writes one error line to stderr', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    reportError(new Error('nope'), { event: 'keepalive', status: 500 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(spy.mock.calls[0]?.[0] as string)).toMatchObject({
      level: 'error',
      event: 'keepalive',
      status: 500,
      error: { name: 'Error', message: 'nope' },
    });
  });
});

// The pure helpers are deliberately duplicated across the two bundles
// (see the header of either file). This is the guard against them drifting.
describe('parity with src/lib/report.ts', () => {
  const keys = ['password', 'accessToken', 'SUPABASE_SERVICE_ROLE_KEY', 'queryKey', 'author'];
  const values: unknown[] = [
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc-def',
    'https://db.supabase.co/rest/v1/households?select=id&apikey=sk-1',
    { apiKey: 'sk-1', nested: [{ token: 't', name: 'flour' }] },
    42,
    null,
  ];
  const thrown: unknown[] = [new Error('boom'), 'boom', { message: 'denied', code: '42501' }, 7];

  test('isSecretKey agrees', () => {
    for (const key of keys) expect(isSecretKey(key), key).toBe(browser.isSecretKey(key));
  });

  test('redact agrees', () => {
    for (const value of values) expect(redact(value)).toEqual(browser.redact(value));
  });

  test('serializeError agrees', () => {
    for (const error of thrown) {
      expect(serializeError(error)).toEqual(browser.serializeError(error));
    }
  });

  test('formatLogLine agrees', () => {
    const fields = { scope: 'query', apiKey: 'sk-1' };
    expect(formatLogLine('error', 'abc', '2026-09-14T00:00:00.000Z', fields)).toBe(
      browser.formatLogLine('error', 'abc', '2026-09-14T00:00:00.000Z', fields),
    );
  });
});
