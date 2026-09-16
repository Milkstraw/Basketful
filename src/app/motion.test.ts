import { describe, expect, test } from 'vitest';
import {
  ENTER,
  EXIT,
  exitDuration,
  isShellRoute,
  itemDelay,
  motionEnabled,
  tabPath,
  transitionDirection,
} from './motion';

describe('tabPath', () => {
  test.each([
    ['/recipes', '/recipes'],
    ['/recipes/r1', '/recipes'],
    ['/recipes/r1/edit', '/recipes'],
    ['/plan', '/plan'],
    ['/plan/2026-09-13', '/plan'],
    ['/settings', '/settings'],
  ])('%s belongs to %s', (pathname, tab) => {
    expect(tabPath(pathname)).toBe(tab);
  });

  // The list lives under Plan's path but belongs to the Shop tab.
  test.each(['/shop', '/plan/2026-09-13/shop', '/plan/2026-09-13/shop/item/i1'])(
    '%s belongs to the Shop tab',
    (pathname) => {
      expect(tabPath(pathname)).toBe('/shop');
    },
  );

  test('a path outside the four tabs belongs to none of them', () => {
    expect(tabPath('/_tokens')).toBeUndefined();
  });
});

describe('transitionDirection', () => {
  test('moving right along the nav pill sends the old screen left', () => {
    expect(transitionDirection('/recipes', '/plan')).toBe(-1);
    expect(transitionDirection('/plan', '/settings')).toBe(-1);
    expect(transitionDirection('/recipes', '/settings')).toBe(-1);
  });

  test('moving back along the nav pill sends it right', () => {
    expect(transitionDirection('/plan', '/recipes')).toBe(1);
    expect(transitionDirection('/settings', '/recipes')).toBe(1);
  });

  test('the shopping list sits to the right of the plan it came from', () => {
    expect(transitionDirection('/plan/2026-09-13', '/plan/2026-09-13/shop')).toBe(-1);
    expect(transitionDirection('/plan/2026-09-13/shop', '/plan/2026-09-13')).toBe(1);
  });

  test('a push within one tab counts as moving right, a pop as moving left', () => {
    expect(transitionDirection('/recipes', '/recipes/r1')).toBe(-1);
    expect(transitionDirection('/recipes/r1', '/recipes/r1/edit')).toBe(-1);
    expect(transitionDirection('/recipes/r1/edit', '/recipes/r1')).toBe(1);
    expect(transitionDirection('/recipes/r1', '/recipes')).toBe(1);
  });

  test('two screens at the same depth in one tab read as moving right', () => {
    expect(transitionDirection('/recipes/r1', '/recipes/r2')).toBe(-1);
    expect(transitionDirection('/plan/2026-09-13', '/plan/2026-09-20')).toBe(-1);
  });
});

describe('itemDelay', () => {
  test('each item is one stagger behind the last', () => {
    expect(itemDelay(0, 'in')).toBe(0);
    expect(itemDelay(3, 'in')).toBe(3 * ENTER.stagger);
    expect(itemDelay(2, 'out')).toBe(2 * EXIT.stagger);
  });

  test('past the cap items share the last delay', () => {
    expect(itemDelay(ENTER.cap, 'in')).toBe(ENTER.cap * ENTER.stagger);
    expect(itemDelay(40, 'in')).toBe(ENTER.cap * ENTER.stagger);
    expect(itemDelay(40, 'out')).toBe(EXIT.cap * EXIT.stagger);
  });

  test('a negative index is treated as the first item', () => {
    expect(itemDelay(-1, 'in')).toBe(0);
  });
});

describe('exitDuration', () => {
  test('covers the last item that has to leave', () => {
    expect(exitDuration(1)).toBe(EXIT.duration);
    expect(exitDuration(4)).toBe(EXIT.duration + 3 * EXIT.stagger);
  });

  test('is bounded however long the screen is', () => {
    expect(exitDuration(200)).toBe(EXIT.duration + EXIT.cap * EXIT.stagger);
  });

  test('an empty screen still waits out one departure', () => {
    expect(exitDuration(0)).toBe(EXIT.duration);
  });
});

test('cook mode is outside the shell', () => {
  expect(isShellRoute('/recipes/r1/cook')).toBe(false);
  expect(isShellRoute('/recipes/r1')).toBe(true);
  expect(isShellRoute('/plan/2026-09-13/shop')).toBe(true);
});

describe('motionEnabled', () => {
  const fakeWindow = (matches: boolean, canAnimate: boolean) =>
    ({
      matchMedia: () => ({ matches }),
      Element: { prototype: canAnimate ? { animate: () => {} } : {} },
    }) as unknown as Window & typeof globalThis;

  test('on when nothing objects', () => {
    expect(motionEnabled(fakeWindow(false, true))).toBe(true);
  });

  test('off when the reader asked for reduced motion', () => {
    expect(motionEnabled(fakeWindow(true, true))).toBe(false);
  });

  test('off where the keyframes could not run anyway', () => {
    expect(motionEnabled(fakeWindow(false, false))).toBe(false);
    expect(motionEnabled({} as Window & typeof globalThis)).toBe(false);
  });

  test('off under the test environment, so navigation stays synchronous', () => {
    expect(motionEnabled()).toBe(false);
  });
});
