import { describe, expect, test } from 'vitest';
import { servingsFor, servingsMultiplier, stepServings, weekStart } from './servings';

describe('servingsMultiplier', () => {
  test.each([
    [4, 4, 1],
    [4, 8, 0.5],
    [6, 4, 1.5],
    [7, 6, 7 / 6], // exact, not rounded to 1.25
    [1, 12, 1 / 12],
    [4, null, 1], // yield unknown
    [4, 0, 1],
  ])('want %s of a recipe making %s -> %s', (wanted, makes, expected) => {
    expect(servingsMultiplier(wanted, makes)).toBe(expected);
  });
});

test('servingsFor: what a stored multiplier stands for', () => {
  expect(servingsFor(4, 1.5)).toBe(6);
  expect(servingsFor(6, 1.25)).toBe(7.5);
  expect(servingsFor(3, 1 / 3)).toBe(1);
});

describe('stepServings', () => {
  test.each([
    [6, 1, 7],
    [6, -1, 5],
    [4.5, 1, 5], // a half left by the old rounding lands on a whole serving
    [4.5, -1, 4],
    [1, -1, 1], // never below 1
    [1.5, -1, 1],
  ] as const)('from %s, a tap of %s -> %s', (from, delta, to) => {
    expect(stepServings(from, delta)).toBe(to);
  });

  test.each([5, 6, 7, 8, 12])(
    'any whole count of a recipe making %s survives the plan',
    (makes) => {
      for (let n = 1; n <= 3 * makes; n++) {
        expect(servingsFor(makes, servingsMultiplier(n, makes))).toBe(n);
      }
    },
  );
});

describe('weekStart', () => {
  test('Sunday start: a Wednesday goes back to Sunday', () => {
    expect(weekStart(new Date(2026, 8, 16), 0)).toBe('2026-09-13');
  });
  test('Monday start: a Sunday goes back six days', () => {
    expect(weekStart(new Date(2026, 8, 13), 1)).toBe('2026-09-07');
  });
  test('the start day itself is its own week', () => {
    expect(weekStart(new Date(2026, 8, 13), 0)).toBe('2026-09-13');
  });
  test('late evening stays on the local day, across a month boundary', () => {
    expect(weekStart(new Date(2026, 9, 1, 23, 30), 0)).toBe('2026-09-27');
  });
});
