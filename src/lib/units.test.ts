import { describe, expect, test } from 'vitest';
import {
  convert,
  formatAmount,
  formatLiquid,
  amountText,
  formatNumber,
  parseAmount,
  formatQuantity,
  isMeasured,
  sameKind,
} from './units';

describe('convert', () => {
  test('within a family', () => {
    expect(convert(3, 'tsp', 'tbsp')).toBe(1);
    expect(convert(1, 'cup', 'fl oz')).toBe(8);
    expect(convert(4, 'quart', 'gallon')).toBe(1);
    expect(convert(16, 'oz', 'lb')).toBe(1);
    expect(convert(1500, 'g', 'kg')).toBe(1.5);
  });

  test('US and metric of the same kind convert with the spec factors', () => {
    expect(convert(1, 'cup', 'ml')).toBeCloseTo(236.6);
    expect(convert(1, 'oz', 'g')).toBeCloseTo(28.35);
  });

  test('volume and weight never convert; countables do not convert', () => {
    expect(convert(1, 'cup', 'g')).toBeNull();
    expect(convert(1, 'clove', 'tsp')).toBeNull();
    expect(convert(1, null, 'cup')).toBeNull();
    expect(sameKind('cup', 'ml')).toBe(true);
    expect(sameKind('cup', 'g')).toBe(false);
    expect(isMeasured('clove')).toBe(false);
    expect(isMeasured('fl oz')).toBe(true);
  });
});

describe('formatNumber', () => {
  test('mixed numbers, never decimals', () => {
    expect(formatNumber(0.5)).toBe('½');
    expect(formatNumber(1.5)).toBe('1 ½');
    expect(formatNumber(2.25)).toBe('2 ¼');
    expect(formatNumber(0.6667)).toBe('⅔');
    expect(formatNumber(3)).toBe('3');
  });

  test('snaps float drift to the nearest eighth or third (3 x 1/3 renders 1)', () => {
    expect(formatNumber(0.3333 * 3)).toBe('1');
    expect(formatNumber(1.0001)).toBe('1');
    expect(formatNumber(0.37)).toBe('⅜');
    expect(formatNumber(1.32)).toBe('1 ⅓');
  });

  test('a positive amount never renders as 0', () => {
    expect(formatNumber(0.02)).toBe('⅛');
  });
});

// Spec 4.7 step 4 and the section 10 display cases lib/units.ts owns.
describe('formatQuantity', () => {
  test('rolls up to the largest unit the total reaches a whole one of', () => {
    expect(formatQuantity(6, 'tsp', 'us')).toBe('2 tbsp'); // 3 tsp + 1 tbsp
    expect(formatQuantity(4, 'cup', 'us')).toBe('1 quart');
    expect(formatQuantity(5, 'cup', 'us')).toBe('1 ¼ quarts');
    expect(formatQuantity(16, 'oz', 'us')).toBe('1 lb'); // 12 oz + 4 oz
    expect(formatQuantity(16, 'fl oz', 'us')).toBe('2 cups'); // 8 fl oz + 1 cup
  });

  test('below the next threshold the unit stays as written', () => {
    expect(formatQuantity(3, 'cup', 'us')).toBe('3 cups');
    expect(formatQuantity(6, 'fl oz', 'us')).toBe('6 fl oz');
    expect(formatQuantity(1, 'pint', 'us')).toBe('1 pint');
  });

  test('never rolls down to a smaller unit', () => {
    expect(formatQuantity(0.5, 'cup', 'us')).toBe('½ cup');
    expect(formatQuantity(1.5, 'cup', 'us')).toBe('1 ½ cups');
  });

  test('three thirds of a cup reads 1 cup', () => {
    expect(formatQuantity(0.3333 + 0.3333 + 0.3333, 'cup', 'us')).toBe('1 cup');
  });

  test('display follows the viewing user unit system', () => {
    expect(formatQuantity(3, 'cup', 'us')).toBe('3 cups');
    expect(formatQuantity(3, 'cup', 'metric')).toBe('710 ml');
    expect(formatQuantity(500, 'g', 'us')).toBe('1.1 lb');
    expect(formatQuantity(1500, 'g', 'metric')).toBe('1.5 kg');
    expect(formatQuantity(250, 'ml', 'metric')).toBe('250 ml');
  });

  test('countable units round up to a whole number', () => {
    expect(formatQuantity(2.5, null, 'us')).toBe('3');
    expect(formatQuantity(1.2, 'clove', 'us')).toBe('2 cloves');
    expect(formatQuantity(1, 'can', 'metric')).toBe('1 can');
    expect(formatQuantity(2, 'bunch', 'us')).toBe('2 bunches');
  });

  test('an unknown unit is shown as written', () => {
    expect(formatQuantity(2, 'handful', 'us')).toBe('2 handful');
  });
});

// #76: a liquid's total is in fl oz (US) or ml / l (metric), never rolled up to cups.
describe('formatLiquid', () => {
  test('US: fl oz from any volume unit, as a mixed number', () => {
    expect(formatLiquid(16, 'fl oz', 'us')).toBe('16 fl oz');
    expect(formatLiquid(2, 'cup', 'us')).toBe('16 fl oz');
    expect(formatLiquid(1, 'quart', 'us')).toBe('32 fl oz');
    expect(formatLiquid(1, 'gallon', 'us')).toBe('128 fl oz');
    expect(formatLiquid(3, 'tbsp', 'us')).toBe('1 ½ fl oz');
    expect(formatLiquid(1, 'fl oz', 'us')).toBe('1 fl oz');
  });

  test('US: under a fluid ounce, teaspoons and tablespoons stay as they were', () => {
    expect(formatLiquid(1, 'tsp', 'us')).toBe('1 tsp');
    expect(formatLiquid(0.25, 'tsp', 'us')).toBe('¼ tsp');
    expect(formatLiquid(3, 'tsp', 'us')).toBe('1 tbsp');
    expect(formatLiquid(1, 'tbsp', 'us')).toBe('1 tbsp');
    // From a fluid ounce up it is fl oz again.
    expect(formatLiquid(2, 'tbsp', 'us')).toBe('1 fl oz');
    expect(formatLiquid(6, 'tsp', 'us')).toBe('1 fl oz');
    // And a fraction of an ounce that was stored in fl oz keeps its unit.
    expect(formatLiquid(0.5, 'fl oz', 'us')).toBe('½ fl oz');
  });

  test('US: a spoonful stored in ml reads in spoons too', () => {
    expect(formatLiquid(5, 'ml', 'us')).toBe('1 tsp');
    expect(formatLiquid(15, 'ml', 'us')).toBe('1 tbsp');
    expect(formatLiquid(30, 'ml', 'us')).toBe('1 fl oz');
    expect(formatLiquid(250, 'ml', 'us')).toBe('8 ½ fl oz');
  });

  test('US: the same total as formatQuantity would roll up', () => {
    expect(formatQuantity(16, 'fl oz', 'us')).toBe('2 cups');
    expect(formatLiquid(16, 'fl oz', 'us')).toBe('16 fl oz');
  });

  test('metric: ml below a litre, l from a litre, whatever the unit stored', () => {
    expect(formatLiquid(16, 'fl oz', 'metric')).toBe('473 ml');
    expect(formatLiquid(250, 'ml', 'metric')).toBe('250 ml');
    expect(formatLiquid(1, 'l', 'metric')).toBe('1 l');
    expect(formatLiquid(1, 'gallon', 'metric')).toBe('3.79 l');
  });

  test('a total that is not a volume reads as formatQuantity does', () => {
    expect(formatLiquid(500, 'g', 'us')).toBe(formatQuantity(500, 'g', 'us'));
    expect(formatLiquid(2, null, 'us')).toBe(formatQuantity(2, null, 'us'));
  });
});

describe('formatAmount', () => {
  test.each([
    [1.5, null, 'cup', 1, '1 ½ cups'],
    [1, null, 'cup', 1, '1 cup'],
    [1, null, 'onion', 0.5, '½ onion'],
    [2, 3, null, 1, '2–3'],
    [1, 2, 'clove', 2, '2–4 cloves'],
    [250, null, 'g', 1.5, '375 g'],
    [null, null, 'pinch', 1, 'pinch'],
    [null, null, null, 1, ''],
  ])('%s–%s %s x%s -> %s', (q, max, unit, m, expected) => {
    expect(formatAmount(q, max, unit, m)).toBe(expected);
  });
});

// #121: an amount typed into an ingredient row's box by hand.
describe('parseAmount', () => {
  test.each([
    ['2', 2],
    ['1.5', 1.5],
    ['1,5', 1.5],
    ['1/2', 0.5],
    ['1 1/2', 1.5],
    [' 3 / 4 ', 0.75],
    ['½', 0.5],
    ['1½', 1.5],
    ['1 ½', 1.5],
    ['⅓', 1 / 3],
    ['0', 0],
    ['12/4', 3],
    ['11/2', 5.5],
    ['10 1/4', 10.25],
    ['1,000', 1000],
    ['1,25', 1.25],
  ])('%s is %s', (text, amount) => {
    expect(parseAmount(text)).toBeCloseTo(amount);
  });

  test('an empty box is no amount at all', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('  ')).toBeNull();
  });

  test.each(['abc', '1/', '1.', '/2', '1/0', '1 1/0', '1-2', '½½', '2 cups', '1.5 1/2', '2.5½'])(
    '%s is not an amount',
    (text) => {
      expect(parseAmount(text)).toBeUndefined();
    },
  );

  test('what the app writes reads back as the same amount', () => {
    for (const amount of [0.25, 0.5, 1.5, 2 + 2 / 3, 12]) {
      expect(parseAmount(formatNumber(amount))).toBeCloseTo(amount);
    }
  });
});

describe('amountText', () => {
  test.each([
    [0.5, '½'],
    [1.5, '1 ½'],
    [1 / 3, '⅓'],
    [3, '3'],
    [1.2, '1.2'],
    [0.2, '0.2'],
    [2.1, '2.1'],
    [0.01, '0.01'],
    [1234.5678, '1234.568'],
  ])('%s reads %s, which reads back as the same amount', (amount, text) => {
    expect(amountText(amount)).toBe(text);
    expect(parseAmount(text)).toBeCloseTo(amount, 2);
  });
});
