import { describe, expect, test } from 'vitest';
import { ERROR_CODES } from '@/lib/errorCodes';
import {
  FUNCTION_ERROR_CODES,
  FunctionError,
  importErrorCode,
  importErrorMessage,
} from './importApi';

const message = (code: string, httpStatus = 401, siteStatus?: number) =>
  importErrorMessage(new FunctionError(httpStatus, code, siteStatus));

describe('importErrorMessage', () => {
  // The three refusals used to share one message, which sent the reader to the
  // sign-in screen for two problems signing in again cannot fix.
  test('each way of being refused reads differently', () => {
    expect(message('no_session')).toMatch(/session expired/i);
    expect(message('no_household')).toMatch(/not in a household/i);
    expect(message('misconfigured', 500)).toMatch(/not set up/i);
  });

  test('the site refusing us is the site, not the reader', () => {
    expect(message('http_error', 502, 403)).toBe(
      'The site refused the request. Paste the recipe text instead, or add it by hand.',
    );
    expect(message('text_too_large', 413)).toBe('That text is too long to read.');
    expect(message('http_error', 502, 500)).toMatch(/\(500\)/);
    expect(message('timeout', 504)).toMatch(/too long/i);
    expect(message('blocked_host', 400)).toMatch(/private address/i);
  });

  test('#146: the import limit points at Settings > Plan', () => {
    expect(message('import_limit', 402)).toBe(
      'This month’s imports on the free plan are used. See Settings > Plan.',
    );
  });

  test('anything unrecognised still says what to do next', () => {
    expect(message('something_new', 500)).toMatch(/by hand/i);
    expect(importErrorMessage(new Error('offline'))).toMatch(/could not reach/i);
  });
});

describe('importErrorCode (#115)', () => {
  const code = (name: string, siteStatus?: number) =>
    importErrorCode(new FunctionError(502, name, siteStatus));

  test('every function error string has a code of its own, in the list', () => {
    const codes = Object.entries(FUNCTION_ERROR_CODES).map(([name]) => code(name));
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(ERROR_CODES).toHaveProperty(c);
    expect(codes).not.toContain('E1399');
  });

  test('http_error is split by whether the site refused us', () => {
    expect(code('http_error', 403)).toBe('E1311');
    expect(code('http_error', 401)).toBe('E1311');
    expect(code('http_error', 500)).toBe('E1312');
  });

  test('an unreachable service and an unknown string have their own codes', () => {
    expect(importErrorCode(new TypeError('Failed to fetch'))).toBe('E1301');
    expect(code('something_new')).toBe('E1399');
  });
});
