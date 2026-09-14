import { describe, expect, test } from 'vitest';
import { convert, formatAmount, formatNumber, formatQuantity, isMeasured, sameKind } from './units';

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
