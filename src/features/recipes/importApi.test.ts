import { describe, expect, test } from 'vitest';
import { FunctionError, importErrorMessage } from './importApi';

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
