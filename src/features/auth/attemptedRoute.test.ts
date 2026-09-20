import { beforeEach, expect, test } from 'vitest';
import { isInAppPath, rememberRoute, takeRoute } from './attemptedRoute';

const KEY = 'basketful.attempted-route';

beforeEach(() => sessionStorage.clear());

test('an in-app path survives the round trip', () => {
  rememberRoute('/plan/2026-09-20/shop');
  expect(takeRoute()).toBe('/plan/2026-09-20/shop');
});

test('a query string is kept', () => {
  rememberRoute('/recipes?q=soup');
  expect(takeRoute()).toBe('/recipes?q=soup');
});

test('the default is not worth remembering', () => {
  rememberRoute('/');
  expect(takeRoute()).toBeNull();
});

test('the default clears an earlier route rather than letting it outlive itself', () => {
  rememberRoute('/plan/2026-09-20/shop');
  rememberRoute('/');
  expect(takeRoute()).toBeNull();
});

test('it is restored once', () => {
  rememberRoute('/settings');
  expect(takeRoute()).toBe('/settings');
  expect(takeRoute()).toBeNull();
});

test('nothing remembered is nothing restored', () => {
  expect(takeRoute()).toBeNull();
});

test('somewhere else is never a route we restore', () => {
  for (const hostile of [
    'https://evil.example/steal',
    '//evil.example/steal',
    '/\\evil.example/steal',
    'javascript:alert(1)',
    'recipes',
    '',
  ]) {
    expect(isInAppPath(hostile)).toBe(false);
    rememberRoute(hostile);
    expect(takeRoute()).toBeNull();
  }
});

test('a value planted directly in storage is still checked on the way out', () => {
  sessionStorage.setItem(KEY, 'https://evil.example/steal');
  expect(takeRoute()).toBeNull();
  sessionStorage.setItem(KEY, '//evil.example');
  expect(takeRoute()).toBeNull();
});

test('a control character is not a path', () => {
  expect(isInAppPath(['/recipes', 'Set-Cookie: x'].join(String.fromCharCode(10)))).toBe(false);
  expect(isInAppPath(null)).toBe(false);
  expect(isInAppPath(undefined)).toBe(false);
});
