import { describe, expect, test } from 'vitest';
import { servingsMultiplier, weekStart } from './servings';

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
