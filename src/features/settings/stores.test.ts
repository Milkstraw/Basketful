import { describe, expect, test } from 'vitest';
import { swapAisle } from './stores';

describe('swapAisle', () => {
  test('swaps with the previous item on "up"', () => {
    expect(swapAisle(['a', 'b', 'c'], 1, 'up')).toEqual(['b', 'a', 'c']);
  });

  test('swaps with the next item on "down"', () => {
    expect(swapAisle(['a', 'b', 'c'], 1, 'down')).toEqual(['a', 'c', 'b']);
  });

  test('the top row moving up is a no-op', () => {
    expect(swapAisle(['a', 'b', 'c'], 0, 'up')).toEqual(['a', 'b', 'c']);
  });

  test('the bottom row moving down is a no-op', () => {
    expect(swapAisle(['a', 'b', 'c'], 2, 'down')).toEqual(['a', 'b', 'c']);
  });

  test('does not mutate the input', () => {
    const order = ['a', 'b', 'c'];
    swapAisle(order, 1, 'up');
    expect(order).toEqual(['a', 'b', 'c']);
  });
});
