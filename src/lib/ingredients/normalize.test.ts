import { describe, expect, test } from 'vitest';
import { buildAliasIndex, normalizeName, singularize } from './normalize';

const catalog = buildAliasIndex([
  { canonical_name: 'green onion', aliases: ['scallion', 'scallions', 'spring onion'] },
  { canonical_name: 'egg', aliases: ['large egg'] },
  { canonical_name: 'chickpeas', aliases: ['garbanzo beans'] },
  { canonical_name: 'black pepper', aliases: ['freshly ground black pepper', 'pepper'] },
]);
const empty = buildAliasIndex([]);

// Spec section 10, lib/ingredients/normalize.ts.
describe('spec section 10', () => {
  test('singularize', () => {
    expect(normalizeName('eggs', empty)).toBe('egg');
    expect(normalizeName('tomatoes', empty)).toBe('tomato');
  });

  test('strip prep after a comma', () => {
    expect(normalizeName('green onions, sliced', empty)).toBe('green onion');
  });

  test('alias lookup', () => {
    expect(normalizeName('scallion', catalog)).toBe('green onion');
    expect(normalizeName('Scallions, thinly sliced', catalog)).toBe('green onion');
  });

  test('unknown name passes through', () => {
    expect(normalizeName('dragon fruit', catalog)).toBe('dragon fruit');
  });
});

describe('normalizeName', () => {
  test('lowercases, trims, and collapses spaces', () => {
    expect(normalizeName('  Yellow   Onion ', empty)).toBe('yellow onion');
  });

  test('drops parentheticals and leading prep words', () => {
    expect(normalizeName('finely chopped fresh parsley (about 1 cup)', empty)).toBe('parsley');
    expect(normalizeName('minced garlic', empty)).toBe('garlic');
  });

  test('keeps words that change what you buy', () => {
    expect(normalizeName('ground beef', empty)).toBe('ground beef');
    expect(normalizeName('shredded cheddar', empty)).toBe('shredded cheddar');
  });

  test('aliases match regardless of plural form on either side', () => {
    expect(normalizeName('garbanzo bean', catalog)).toBe('chickpeas');
    expect(normalizeName('chickpea', catalog)).toBe('chickpeas');
    expect(normalizeName('large eggs', catalog)).toBe('egg');
  });

  test('an alias that matches before prep stripping wins', () => {
    expect(normalizeName('freshly ground black pepper', catalog)).toBe('black pepper');
  });
});

describe('singularize', () => {
  test.each([
    ['eggs', 'egg'],
    ['tomatoes', 'tomato'],
    ['potatoes', 'potato'],
    ['berries', 'berry'],
    ['cookies', 'cookie'],
    ['peaches', 'peach'],
    ['radishes', 'radish'],
    ['boxes', 'box'],
    ['cloves', 'clove'],
    ['olives', 'olive'],
    ['leaves', 'leaf'],
    ['halves', 'half'],
    ['limes', 'lime'],
    ['sauces', 'sauce'],
    ['brussels sprouts', 'brussels sprout'],
    ['hummus', 'hummus'],
    ['couscous', 'couscous'],
    ['asparagus', 'asparagus'],
    ['molasses', 'molasses'],
    ['swiss cheese', 'swiss cheese'],
    ['grits', 'grits'],
    ['pasta', 'pasta'],
  ])('%s -> %s', (word, singular) => {
    expect(singularize(word)).toBe(singular);
  });
});
