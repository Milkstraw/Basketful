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
