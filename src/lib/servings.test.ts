import { describe, expect, test } from 'vitest';
import { servingsFor, servingsMultiplier, stepPlannedServings, weekStart } from './servings';

describe('servingsMultiplier', () => {
  test.each([
    [4, 4, 1],
    [4, 8, 0.5],
    [6, 4, 1.5],
    [5, 6, 0.75], // 0.833 -> 0.75
    [1, 12, 0.25], // 0.083 -> floor of 0.25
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

describe('stepPlannedServings', () => {
  test.each([
    [6, 1, 4, 7], // a yield of 4 steps one serving at a time
    [6, -1, 4, 5],
    [2, 1, 2, 3], // 1.5x
    [8, 1, 8, 10], // 9 of 8 rounds to 1.25x: the tap lands on what the plan holds
    [8, -1, 8, 6],
    [12, 1, 12, 15], // a single tap is never undone by the rounding
    [12, -1, 12, 9],
    [6, 1, 6, 7.5],
    [7.5, 1, 6, 9],
    [7.5, -1, 6, 6],
    [2, -1, 8, 2], // already at the 0.25 floor
    [1, -1, 1, 1],
  ] as const)('from %s, a tap of %s on a recipe making %s -> %s', (from, delta, makes, to) => {
    expect(stepPlannedServings(from, delta, makes)).toBe(to);
    // And it is exactly what the plan will store.
    expect(servingsFor(makes, servingsMultiplier(to, makes))).toBe(to);
  });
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
