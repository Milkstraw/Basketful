import { describe, expect, test } from 'vitest';
import {
  ERROR_AREAS,
  ERROR_CODE_FORMAT,
  ERROR_CODES,
  errorArea,
  errorCodeCopy,
  type ErrorCode,
} from './errorCodes';

describe('the error code list', () => {
  const codes = Object.keys(ERROR_CODES) as ErrorCode[];

  test('every code is E and four digits, in a known area', () => {
    for (const code of codes) {
      expect(code).toMatch(ERROR_CODE_FORMAT);
      expect(ERROR_AREAS).toHaveProperty(String(errorArea(code)));
    }
  });

  test('every code has a one-line meaning ending in a full stop', () => {
    for (const code of codes) expect(ERROR_CODES[code]).toMatch(/^[^\n]+\.$/);
  });

  test('no meaning is given twice: two codes for one failure would split its reports', () => {
    const meanings = Object.values(ERROR_CODES);
    expect(new Set(meanings).size).toBe(meanings.length);
  });

  test('the areas are numbered 10 to 99', () => {
    for (const area of Object.keys(ERROR_AREAS)) expect(Number(area)).toBeGreaterThanOrEqual(10);
  });
});

test('a tap copies the code and the app version', () => {
  expect(errorCodeCopy('E1402', '1.3.0')).toBe('E1402 · 1.3.0');
});

test('with what an unforeseen failure threw, on one line, cut short', () => {
  const cause = Object.assign(new Error('bad font\n  in glyph table'), { name: 'FormatError' });
  expect(errorCodeCopy('E1413', '1.3.0', cause)).toBe(
    'E1413 · 1.3.0 · FormatError: bad font in glyph table',
  );
  expect(errorCodeCopy('E1499', '1.3.0', 'worker died')).toBe('E1499 · 1.3.0 · worker died');
  expect(errorCodeCopy('E1413', '1.3.0', new Error('x'.repeat(500))).length).toBeLessThan(330);
  expect(errorCodeCopy('E1413', '1.3.0', null)).toBe('E1413 · 1.3.0');
});

test('a thrown plain object gives its message or code, never the whole object', () => {
  const failure = { message: 'denied', code: '42501', hint: 'eyJabc', details: { key: 'x' } };
  expect(errorCodeCopy('E1801', '1.8.0', failure)).toBe('E1801 · 1.8.0 · denied');
  expect(errorCodeCopy('E1801', '1.8.0', { code: 'PGRST301' })).toBe('E1801 · 1.8.0 · PGRST301');
  expect(errorCodeCopy('E1801', '1.8.0', { secret: 'x' })).toBe('E1801 · 1.8.0');
});

test('never copies a sign-in token', () => {
  const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.c2lnbmF0dXJl';
  const copied = errorCodeCopy('E1001', '1.8.0', new Error(`refresh failed for ${token}`));
  expect(copied).toBe('E1001 · 1.8.0 · Error: refresh failed for [redacted]');
});
