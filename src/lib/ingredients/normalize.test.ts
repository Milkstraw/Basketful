import { describe, expect, test } from 'vitest';
import { SIZE_WORDS as PARSER_SIZE_WORDS } from './parse';
import {
  buildAliasIndex,
  LEADING_SIZE_WORDS,
  hasSizeOrPackaging,
  normalizeListName,
  normalizeName,
  singularize,
  typedNameKey,
} from './normalize';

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

// #83: the grocery list ignores sizes and packaging; the recipe does not.
describe('normalizeListName', () => {
  test.each([
    ['medium carrots', 'carrot', null],
    ['medium carrot', 'carrot', null],
    ['carrots', 'carrot', null],
    ['medium yellow onion', 'yellow onion', null],
    ['small bunch cilantro', 'cilantro', 'bunch'],
    ['small bunch green onion', 'green onion', 'bunch'],
    ['small head red cabbage', 'red cabbage', 'head'],
    ['crowns broccoli', 'broccoli', 'crown'],
    ['jar diced pimento', 'pimento', 'jar'],
    ['large cloves garlic', 'garlic', 'clove'],
    ['large clove garlic', 'garlic', 'clove'],
    ['stick butter', 'butter', 'stick'],
    ['block cream cheese', 'cream cheese', 'block'],
    ['bag spinach', 'spinach', 'bag'],
    ['package cream cheese', 'cream cheese', 'package'],
    ['can diced tomatoes', 'tomato', 'can'],
    ['jumbo eggs', 'egg', null],
    ['extra-large eggs', 'egg', null],
    ['extra large eggs', 'egg', null],
    ['Large  Medium Carrots', 'carrot', null],
    ['bunches cilantro', 'cilantro', 'bunch'],
  ])('%s -> %s (%s)', (name, plain, packaging) => {
    expect(normalizeListName(name, empty)).toEqual({ name: plain, packaging });
  });

  test('the first packaging word is the one reported', () => {
    expect(normalizeListName('small bunch head lettuce', empty)).toEqual({
      name: 'lettuce',
      packaging: 'bunch',
    });
  });

  test('words that change the product stay', () => {
    for (const [name, kept] of [
      ['whole nutmeg', 'whole nutmeg'],
      ['whole cloves', 'whole clove'],
      ['ground beef', 'ground beef'],
      ['smoked paprika', 'smoked paprika'],
      ['shredded cheese', 'shredded cheese'],
      ['cloves', 'clove'],
    ] as const) {
      expect(normalizeListName(name, empty)).toEqual({ name: kept, packaging: null });
    }
  });

  test('a name that is only a size or packaging word is left whole', () => {
    expect(normalizeListName('large', empty).name).toBe('large');
    expect(normalizeListName('bunch', empty).name).toBe('bunch');
    expect(normalizeListName('extra large', empty).name).toBe('extra large');
  });

  test('trailing words are not touched', () => {
    expect(normalizeListName('garlic cloves', empty).name).toBe('garlic clove');
    expect(normalizeListName('tomatoes in a can', empty).name).toBe('tomatoes in a can');
  });

  test('then prep, plurals and catalog aliases apply, as for any name', () => {
    expect(normalizeListName('medium scallions, sliced', catalog)).toEqual({
      name: 'green onion',
      packaging: null,
    });
    expect(normalizeListName('small bunch scallions', catalog)).toEqual({
      name: 'green onion',
      packaging: 'bunch',
    });
    expect(normalizeListName('large eggs', catalog)).toEqual({ name: 'egg', packaging: null });
  });

  test('an old catalog entry that kept its size is found through its alias', () => {
    const migrated = buildAliasIndex([{ canonical_name: 'carrot', aliases: ['medium carrot'] }]);
    expect(normalizeListName('medium carrots', migrated).name).toBe('carrot');
  });
});

describe('normalizeName is not the list name', () => {
  test('it keeps sizes and packaging, so a saved recipe line says what the recipe said', () => {
    expect(normalizeName('medium carrots', empty)).toBe('medium carrot');
    expect(normalizeName('small bunch cilantro', empty)).toBe('small bunch cilantro');
    expect(normalizeName('large cloves garlic', empty)).toBe('large cloves garlic');
  });
});

describe('hasSizeOrPackaging', () => {
  test('is true when the list would drop a leading word', () => {
    expect(hasSizeOrPackaging('Medium Carrots')).toBe(true);
    expect(hasSizeOrPackaging('small bunch cilantro')).toBe(true);
    expect(hasSizeOrPackaging('jar diced pimento')).toBe(true);
  });

  test('is false otherwise', () => {
    expect(hasSizeOrPackaging('carrots')).toBe(false);
    expect(hasSizeOrPackaging('whole cloves')).toBe(false);
    expect(hasSizeOrPackaging('large')).toBe(false);
    expect(hasSizeOrPackaging('garlic cloves')).toBe(false);
  });
});

describe('what is a size, and what is not', () => {
  test('the parser never reads as a unit a size word the list would keep', () => {
    for (const word of PARSER_SIZE_WORDS) expect(LEADING_SIZE_WORDS).toContain(word);
  });

  test('the "of" after packaging goes with it', () => {
    expect(normalizeListName('small bunch of cilantro', empty)).toEqual({
      name: 'cilantro',
      packaging: 'bunch',
    });
    expect(normalizeListName('large can of tomatoes', empty)).toEqual({
      name: 'tomato',
      packaging: 'can',
    });
    expect(normalizeListName('head of lettuce', empty)).toEqual({
      name: 'lettuce',
      packaging: 'head',
    });
  });

  test('a lone packaging word and "of" stays whole', () => {
    expect(normalizeListName('bunch of', empty).name).toBe('of');
  });

  test('a size in front of a variety is part of the name', () => {
    expect(normalizeListName('medium grain rice', empty)).toEqual({
      name: 'medium grain rice',
      packaging: null,
    });
    expect(normalizeListName('large curd cottage cheese', empty).name).toBe(
      'large curd cottage cheese',
    );
    expect(normalizeListName('small curd cottage cheese', empty).name).toBe(
      'small curd cottage cheese',
    );
    expect(normalizeListName('medium shells', empty).name).toBe('medium shell');
    expect(normalizeListName('extra large flake salt', empty).name).toBe('extra large flake salt');
    // But a size in front of anything else still goes, even with a variety further on.
    expect(normalizeListName('medium red beans', empty).name).toBe('red bean');
  });
});

describe('typedNameKey (#73)', () => {
  test('lowercase and singular, with aliases mapped', () => {
    expect(typedNameKey('Eggs', catalog)).toBe('egg');
    expect(typedNameKey('Scallions', catalog)).toBe('green onion');
    expect(typedNameKey('  Paper   Towels ', empty)).toBe('paper towel');
  });

  test('keeps prep, size and packaging words: a typed name is a product', () => {
    expect(typedNameKey('Crushed tomatoes', empty)).toBe('crushed tomato');
    expect(typedNameKey('Fresh basil', empty)).toBe('fresh basil');
    expect(typedNameKey('Large eggs', catalog)).toBe('egg');
    expect(typedNameKey('Jumbo eggs', catalog)).toBe('jumbo egg');
  });
});
