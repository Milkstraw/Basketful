import { expect, test } from 'vitest';
import { isTransientFailure } from './transientFailure';

test('a dropped request is transient', () => {
  expect(isTransientFailure({ status: 0, message: 'TypeError: Failed to fetch' })).toBe(true);
  expect(isTransientFailure({ message: 'NetworkError when attempting to fetch resource' })).toBe(
    true,
  );
  expect(isTransientFailure({ message: 'Load failed' })).toBe(true);
});

test('a rejected token is transient, so the gate reconnects rather than crashing', () => {
  expect(isTransientFailure({ status: 401, message: 'Unauthorized' })).toBe(true);
  expect(isTransientFailure({ code: 'PGRST301', message: 'JWT expired' })).toBe(true);
});

test('a gateway that is busy is transient', () => {
  for (const status of [408, 429, 502, 503, 504]) {
    expect(isTransientFailure({ status })).toBe(true);
  }
});

test('a paused project is not transient - its own screen wins', () => {
  expect(isTransientFailure({ message: 'Project is paused' })).toBe(false);
  expect(isTransientFailure({ status: 540 })).toBe(false);
});

test('a real fault still throws', () => {
  expect(isTransientFailure({ status: 500, message: 'internal error' })).toBe(false);
  expect(isTransientFailure({ code: '42501', message: 'permission denied for table' })).toBe(false);
  expect(isTransientFailure(new Error('boom'))).toBe(false);
});

test('nothing at all is not transient', () => {
  expect(isTransientFailure(null)).toBe(false);
  expect(isTransientFailure(undefined)).toBe(false);
  expect(isTransientFailure('failed to fetch')).toBe(false);
});
