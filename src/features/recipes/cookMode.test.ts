import { expect, test } from 'vitest';
import { highlightStep, openedFromRecipe, returnServings } from './cookMode';

test('no ingredients mentioned: one unmatched part', () => {
  expect(highlightStep('Preheat the oven.', ['chicken thigh', 'lime'])).toEqual([
    { text: 'Preheat the oven.', matched: false },
  ]);
});

test('a single mention is split out and marked matched', () => {
  expect(highlightStep('Grill the chicken thigh for 8 minutes.', ['chicken thigh'])).toEqual([
    { text: 'Grill the ', matched: false },
    { text: 'chicken thigh', matched: true },
    { text: ' for 8 minutes.', matched: false },
  ]);
});

test('matches are case-insensitive', () => {
  expect(highlightStep('Add the Lime juice.', ['lime'])).toEqual([
    { text: 'Add the ', matched: false },
    { text: 'Lime', matched: true },
    { text: ' juice.', matched: false },
  ]);
});

test('longer names win over a shorter name they contain', () => {
  const parts = highlightStep('Whisk the egg yolk in a bowl.', ['egg', 'egg yolk']);
  expect(parts).toContainEqual({ text: 'egg yolk', matched: true });
  expect(parts.filter((p) => p.matched)).toHaveLength(1);
});

test('multiple different ingredients in one step', () => {
  const parts = highlightStep('Combine lime and chicken thigh.', ['chicken thigh', 'lime']);
  expect(parts.filter((p) => p.matched).map((p) => p.text)).toEqual(['lime', 'chicken thigh']);
});

test('no ingredient names at all', () => {
  expect(highlightStep('Serve warm.', [])).toEqual([{ text: 'Serve warm.', matched: false }]);
});

test('openedFromRecipe: only the marker the recipe page sets', () => {
  expect(openedFromRecipe({ fromRecipe: true })).toBe(true);
  expect(openedFromRecipe({ fromRecipe: 'yes' })).toBe(false);
  expect(openedFromRecipe({})).toBe(false);
  expect(openedFromRecipe(null)).toBe(false);
  expect(openedFromRecipe(undefined)).toBe(false);
});

test('returnServings: a positive whole number, or null', () => {
  expect(returnServings({ servings: 6 })).toBe(6);
  expect(returnServings({ servings: 0 })).toBeNull();
  expect(returnServings({ servings: 2.5 })).toBeNull();
  expect(returnServings({ servings: '6' })).toBeNull();
  expect(returnServings({ fromRecipe: true })).toBeNull();
  expect(returnServings(null)).toBeNull();
});
