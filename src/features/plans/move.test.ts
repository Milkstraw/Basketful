import { describe, expect, test } from 'vitest';
import { dayOff, moveRecipe, moveStep, swapRecipes, type Placement } from './move';

const TUE = 2;
const THU = 4;

// Tuesday: a, b, c. Thursday: x, y. Unscheduled: u. Positions deliberately gappy.
const cards: Placement[] = [
  { id: 'a', day: TUE, position: 0 },
  { id: 'b', day: TUE, position: 3 },
  { id: 'c', day: TUE, position: 7 },
  { id: 'x', day: THU, position: 0 },
  { id: 'y', day: THU, position: 1 },
  { id: 'u', day: null, position: 0 },
];

/** The ids in a day's list, in position order, after checking positions are 0..n. */
function list(result: Placement[], day: number | null) {
  const inDay = result.filter((c) => c.day === day).sort((a, b) => a.position - b.position);
  return inDay.map((c) => c.id);
}
function positions(result: Placement[], day: number | null) {
  return result
    .filter((c) => c.day === day)
    .map((c) => c.position)
    .sort((a, b) => a - b);
}

describe('moveRecipe', () => {
  test('move within a day renumbers positions 0..n with no gaps', () => {
    const result = moveRecipe(cards, 'c', TUE, 0);
    expect(list(result, TUE)).toEqual(['c', 'a', 'b']);
    expect(positions(result, TUE)).toEqual([0, 1, 2]);
  });

  test('move from Tuesday to Thursday at index 1 shifts the existing Thursday cards down', () => {
    const result = moveRecipe(cards, 'a', THU, 1);
    expect(list(result, THU)).toEqual(['x', 'a', 'y']);
    expect(positions(result, THU)).toEqual([0, 1, 2]);
    expect(list(result, TUE)).toEqual(['b', 'c']);
    expect(positions(result, TUE)).toEqual([0, 1]);
  });

  test('to and from Unscheduled; an index past the end appends', () => {
    const toBucket = moveRecipe(cards, 'x', null, 99);
    expect(list(toBucket, null)).toEqual(['u', 'x']);
    const back = moveRecipe(toBucket, 'u', THU, 0);
    expect(list(back, THU)).toEqual(['u', 'y']);
    expect(list(back, null)).toEqual(['x']);
    expect(positions(back, null)).toEqual([0]);
  });

  test('onto an empty day; other days keep their objects', () => {
    const result = moveRecipe(cards, 'u', 6, 0);
    expect(list(result, 6)).toEqual(['u']);
    expect(result.find((c) => c.id === 'x')).toBe(cards[3]);
  });

  test('an unknown id changes nothing', () => {
    expect(moveRecipe(cards, 'nope', TUE, 0)).toBe(cards);
  });
});

describe('moveStep', () => {
  test('up and down within the list, a no-op at the ends', () => {
    expect(list(moveStep(cards, 'b', -1), TUE)).toEqual(['b', 'a', 'c']);
    expect(list(moveStep(cards, 'b', 1), TUE)).toEqual(['a', 'c', 'b']);
    expect(list(moveStep(cards, 'a', -1), TUE)).toEqual(['a', 'b', 'c']);
    expect(list(moveStep(cards, 'c', 1), TUE)).toEqual(['a', 'b', 'c']);
  });
});

test('toggling a day off moves its recipes to Unscheduled, appended in order', () => {
  const result = dayOff(cards, TUE);
  expect(list(result, TUE)).toEqual([]);
  expect(list(result, null)).toEqual(['u', 'a', 'b', 'c']);
  expect(positions(result, null)).toEqual([0, 1, 2, 3]);
});

describe('swapRecipes', () => {
  test('two cards trade day and position', () => {
    const result = swapRecipes(cards, 'a', 'x');
    expect(result.find((c) => c.id === 'a')).toEqual({ id: 'a', day: THU, position: 0 });
    expect(result.find((c) => c.id === 'x')).toEqual({ id: 'x', day: TUE, position: 0 });
    expect(list(result, TUE)).toEqual(['x', 'b', 'c']);
    expect(list(result, THU)).toEqual(['a', 'y']);
  });

  test('a swap with Unscheduled sends the day card to the slot the other one held', () => {
    const result = swapRecipes(cards, 'u', 'x');
    expect(result.find((c) => c.id === 'u')).toEqual({ id: 'u', day: THU, position: 0 });
    expect(result.find((c) => c.id === 'x')).toEqual({ id: 'x', day: null, position: 0 });
  });

  test('a card cannot swap with itself, or with one that is not there', () => {
    expect(swapRecipes(cards, 'a', 'a')).toBe(cards);
    expect(swapRecipes(cards, 'a', 'nope')).toBe(cards);
  });
});
