import { beforeEach, expect, test } from 'vitest';
import { hasStoredToken, readStoredSession } from './storedSession';

const KEY = 'sb-abcdefghij-auth-token';
const SESSION = { access_token: 'a.b.c', refresh_token: 'r', user: { id: 'u1' } };

beforeEach(() => localStorage.clear());

test('no entry at all is no session', () => {
  expect(hasStoredToken()).toBe(false);
  expect(readStoredSession()).toBeNull();
});

test('an unrelated key is not a session', () => {
  localStorage.setItem('theme', 'dark');
  expect(hasStoredToken()).toBe(false);
  expect(readStoredSession()).toBeNull();
});

test('a plain JSON entry parses', () => {
  localStorage.setItem(KEY, JSON.stringify(SESSION));
  expect(hasStoredToken()).toBe(true);
  expect(readStoredSession()?.user.id).toBe('u1');
});

test('a base64 entry parses', () => {
  const b64 = btoa(JSON.stringify(SESSION)).replace(/\+/g, '-').replace(/\//g, '_');
  localStorage.setItem(KEY, `base64-${b64}`);
  expect(readStoredSession()?.user.id).toBe('u1');
});

test('a currentSession wrapper parses', () => {
  localStorage.setItem(KEY, JSON.stringify({ currentSession: SESSION, expiresAt: 1 }));
  expect(readStoredSession()?.user.id).toBe('u1');
});

test('an empty entry is no session', () => {
  localStorage.setItem(KEY, '');
  expect(hasStoredToken()).toBe(false);
  expect(readStoredSession()).toBeNull();
});

test('a corrupt entry is no session, and does not throw', () => {
  localStorage.setItem(KEY, '{not json');
  expect(hasStoredToken()).toBe(true);
  expect(readStoredSession()).toBeNull();
});

test('an entry without a user is no session', () => {
  localStorage.setItem(KEY, JSON.stringify({ access_token: 'a.b.c' }));
  expect(readStoredSession()).toBeNull();
});
