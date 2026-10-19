import { describe, expect, test } from 'vitest';
import { itemQuantity } from '@/features/plans/shop';
import { PACKAGING_WORDS } from './normalize';
import { mergeIngredients, purchaseHint, type CatalogEntry, type PlanLine } from './merge';

const WINCO = 'winco';
const COSTCO = 'costco';

let n = 0;
const line = (over: Partial<PlanLine>): PlanLine => ({
  recipe_id: `r${++n}`,
  version_id: `v${n}`,
  title: `Recipe ${n}`,
  raw_text: '',
  quantity: null,
  quantity_max: null,
  unit: null,
  name: 'flour',
  is_optional: false,
  multiplier: 1,
  ...over,
});

const entry = (over: Partial<CatalogEntry>): CatalogEntry => ({
  canonical_name: 'x',
  aliases: [],
  category: null,
  is_staple: false,
  is_liquid: false,
  store_id: null,
  purchase_unit: null,
  purchase_size: null,
  ...over,
});

const merge = (lines: Partial<PlanLine>[], catalog: CatalogEntry[] = []) =>
  mergeIngredients(lines.map(line), catalog, WINCO);
const display = (lines: Partial<PlanLine>[], catalog: CatalogEntry[] = []) => {
  const items = merge(lines, catalog);
  expect(items).toHaveLength(1);
  return items[0]!.quantity_display;
};

describe('unit merging (4.7 step 4)', () => {
  test('2 cup + 1 cup flour -> 3 cups', () => {
    expect(
      display([
        { quantity: 2, unit: 'cup' },
        { quantity: 1, unit: 'cup' },
      ]),
    ).toBe('3 cups');
  });
  test('3 tsp + 1 tbsp -> 2 tbsp', () => {
    expect(
      display([
        { quantity: 3, unit: 'tsp' },
        { quantity: 1, unit: 'tbsp' },
      ]),
    ).toBe('2 tbsp');
  });
  test('1 cup x3 milk -> one row of 3 cups, not a quart', () => {
    const cup = { name: 'milk', quantity: 1, unit: 'cup' };
    expect(display([cup, cup, cup])).toBe('3 cups');
  });
  test('2 cups + 2 cups -> 1 quart; 2 cups + 3 cups -> 1 ¼ quarts', () => {
    expect(
      display([
        { quantity: 2, unit: 'cup' },
        { quantity: 2, unit: 'cup' },
      ]),
    ).toBe('1 quart');
    expect(
      display([
        { quantity: 2, unit: 'cup' },
        { quantity: 3, unit: 'cup' },
      ]),
    ).toBe('1 ¼ quarts');
  });
  test('8 fl oz + 1 cup -> 2 cups; 250 ml + 1 cup -> ml (first family wins)', () => {
    expect(
      display([
        { quantity: 8, unit: 'fl oz' },
        { quantity: 1, unit: 'cup' },
      ]),
    ).toBe('2 cups');
    // Spec 10 says "486 ml"; 250 + 236.6 is 486.6, which the formatter rounds to 487.
    expect(
      display([
        { quantity: 250, unit: 'ml' },
        { quantity: 1, unit: 'cup' },
      ]),
    ).toBe('487 ml');
  });
  test('12 oz + 4 oz -> 1 lb', () => {
    expect(
      display([
        { quantity: 12, unit: 'oz' },
        { quantity: 4, unit: 'oz' },
      ]),
    ).toBe('1 lb');
  });
  test('mixed numbers, no decimals', () => {
    expect(display([{ quantity: 0.5, unit: 'cup' }])).toBe('½ cup');
    expect(display([{ quantity: 1.5, unit: 'cup' }])).toBe('1 ½ cups');
  });
  test('1 cup + 200 g flour -> one row, "1 cup + 200 g", no single quantity', () => {
    const [item] = merge([
      { quantity: 1, unit: 'cup' },
      { quantity: 200, unit: 'g' },
    ]);
    expect(item!.quantity_display).toBe('1 cup + 200 g');
    expect(item!.quantity).toBeNull();
  });
  test('1 egg + 1.5 egg after scaling -> 3, rounded up once after summing', () => {
    const [item] = merge([
      { name: 'egg', quantity: 1 },
      { name: 'egg', quantity: 1, multiplier: 1.5 },
    ]);
    expect(item!.quantity_display).toBe('3');
    expect(item!.quantity).toBe(2.5);
  });
  test('no quantity on either side -> one row, no number', () => {
    const [item] = merge([{ name: 'salt' }, { name: 'salt' }]);
    expect(item!.quantity_display).toBeNull();
    expect(item!.sources).toHaveLength(2);
  });
  test('scaling multiplies, and a range buys for its top end', () => {
    expect(display([{ quantity: 1, unit: 'cup', multiplier: 2 }])).toBe('2 cups');
    expect(display([{ name: 'garlic', quantity: 2, quantity_max: 3, unit: 'clove' }])).toBe(
      '3 cloves',
    );
  });
});

describe('purchase hints', () => {
  const milk = (unit: string, size: number | null) =>
    entry({ canonical_name: 'milk', purchase_unit: unit, purchase_size: size });

  test('3 cups milk with purchase_unit quart -> "¾ quart"', () => {
    const [item] = merge([{ name: 'milk', quantity: 3, unit: 'cup' }], [milk('quart', null)]);
    expect(item!.purchase_display).toBe('¾ quart');
  });
  test('6 cups -> "1 ½ quarts"; sold by the half gallon -> buy 1 half gallon', () => {
    const part = { unit: 'cup', total: 6 };
    expect(purchaseHint(part, milk('quart', null))).toBe('1 ½ quarts');
    expect(purchaseHint(part, milk('gallon', 0.5))).toBe('½ gallon, buy 1 half gallon');
    expect(purchaseHint({ unit: 'cup', total: 10 }, milk('gallon', 0.5))).toBe(
      '¾ gallon, buy 2 half gallons',
    );
  });
  test('200 g milk with purchase_unit quart -> no hint', () => {
    const [item] = merge([{ name: 'milk', quantity: 200, unit: 'g' }], [milk('quart', null)]);
    expect(item!.purchase_display).toBeNull();
  });
  test('6 eggs by the dozen -> buy 1 dozen; 13 -> buy 2 dozen', () => {
    const eggs = entry({ canonical_name: 'egg', purchase_unit: 'dozen', purchase_size: 12 });
    expect(merge([{ name: 'eggs', quantity: 6 }], [eggs])[0]!.purchase_display).toBe('buy 1 dozen');
    expect(merge([{ name: 'egg', quantity: 13 }], [eggs])[0]!.purchase_display).toBe('buy 2 dozen');
  });
  test('a mixed row gets no hint', () => {
    expect(
      merge(
        [
          { name: 'milk', quantity: 1, unit: 'cup' },
          { name: 'milk', quantity: 200, unit: 'g' },
        ],
        [milk('quart', null)],
      )[0]!.purchase_display,
    ).toBeNull();
  });
});

describe('flags, stores, categories, sources', () => {
  test('staple "salt, 1 tsp" is kept and flagged', () => {
    const salt = entry({ canonical_name: 'salt', category: 'Spices', is_staple: true });
    const [item] = merge([{ name: 'salt', quantity: 1, unit: 'tsp' }], [salt]);
    expect(item).toMatchObject({ name: 'salt', is_staple: true, category: 'Spices' });
  });

  test('optional in one recipe -> optional; required in a second -> not optional', () => {
    const optional = { name: 'cilantro', is_optional: true };
    expect(merge([optional])[0]!.is_optional).toBe(true);
    expect(merge([optional, { name: 'cilantro' }])[0]!.is_optional).toBe(false);
  });

  test('catalog store Costco and a line that is not in the catalog stay two rows', () => {
    const onion = entry({ canonical_name: 'yellow onion', aliases: ['onion'], store_id: COSTCO });
    const items = mergeIngredients(
      [line({ name: 'onion', quantity: 1 }), line({ name: 'red onion', quantity: 1 })],
      [onion],
      WINCO,
    );
    expect(items.map((i) => [i.name, i.store_id])).toEqual([
      ['yellow onion', COSTCO],
      ['red onion', WINCO],
    ]);
  });

  test('aliases and plurals merge; unknown names are "Other" at the default store', () => {
    const onion = entry({
      canonical_name: 'yellow onion',
      aliases: ['onion'],
      category: 'Produce',
    });
    const items = merge(
      [
        { name: 'onions', quantity: 1, raw_text: '1 large yellow onion, diced' },
        { name: 'yellow onion', quantity: 1, raw_text: '1 onion' },
        { name: 'dish soap' },
      ],
      [onion],
    );
    expect(items[0]).toMatchObject({
      name: 'yellow onion',
      quantity_display: '2',
      category: 'Produce',
    });
    expect(items[1]).toMatchObject({ name: 'dish soap', category: 'Other', store_id: WINCO });
  });

  test('every contributing line is a source, twice if a recipe lists it twice', () => {
    const [item] = mergeIngredients(
      [
        line({
          recipe_id: 'chili',
          version_id: 'v1',
          title: 'Chili',
          name: 'onion',
          quantity: 1,
          raw_text: '1 onion',
          multiplier: 2,
        }),
        line({
          recipe_id: 'chili',
          version_id: 'v1',
          title: 'Chili',
          name: 'onion',
          quantity: 0.5,
          raw_text: '½ onion, for garnish',
          multiplier: 2,
        }),
      ],
      [],
      WINCO,
    );
    expect(item!.sources).toEqual([
      {
        recipe_id: 'chili',
        version_id: 'v1',
        title: 'Chili',
        raw_text: '1 onion',
        quantity: 2,
        unit: null,
        multiplier: 2,
      },
      {
        recipe_id: 'chili',
        version_id: 'v1',
        title: 'Chili',
        raw_text: '½ onion, for garnish',
        quantity: 1,
        unit: null,
        multiplier: 2,
      },
    ]);
    expect(item!.quantity_display).toBe('3');
  });
});

// #83: the list ignores sizes and packaging; the sources keep each line as written.
describe('sizes and packaging (#83)', () => {
  const carrots = [
    { name: 'medium carrots', quantity: 4, raw_text: '4 medium carrots' },
    { name: 'carrots', quantity: 2, raw_text: '2 carrots' },
  ];

  test('"4 medium carrots" and "2 carrots" are one carrot row: 6', () => {
    const items = merge(carrots);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'carrot', quantity: 6, quantity_display: '6' });
  });

  test('"1 medium yellow onion" and "1 yellow onion" are one row: 2', () => {
    const items = merge([
      { name: 'medium yellow onion', quantity: 1 },
      { name: 'yellow onion', quantity: 1 },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'yellow onion', quantity_display: '2' });
  });

  test('"1 small bunch cilantro" is counted in bunches, and merges with "1 bunch cilantro"', () => {
    expect(display([{ name: 'small bunch cilantro', quantity: 1 }])).toBe('1 bunch');
    const items = merge([
      { name: 'small bunch cilantro', quantity: 1 },
      { name: 'cilantro', quantity: 1, unit: 'bunch' },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'cilantro', quantity: 2, unit: 'bunch' });
    expect(items[0]!.quantity_display).toBe('2 bunches');
  });

  test('"large cloves garlic" and "garlic" in cloves are one row', () => {
    const items = merge([
      { name: 'large cloves garlic', quantity: 2 },
      { name: 'garlic', quantity: 3, unit: 'clove' },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'garlic', quantity: 5, unit: 'clove' });
  });

  test('a unit on the line wins over the packaging word', () => {
    const items = merge([{ name: 'jar pimento', quantity: 8, unit: 'oz' }]);
    expect(items[0]).toMatchObject({ name: 'pimento', quantity: 8, unit: 'oz' });
  });

  test('whole cloves and whole nutmeg stay their own rows, apart from the ground spices', () => {
    const items = merge([
      { name: 'whole cloves', quantity: 5 },
      { name: 'whole nutmeg', quantity: 0.5 },
      { name: 'ground cloves', quantity: 1, unit: 'tsp' },
      { name: 'ground nutmeg', quantity: 1, unit: 'tsp' },
    ]);
    expect(items.map((i) => i.name)).toEqual([
      'whole clove',
      'whole nutmeg',
      'ground clove',
      'ground nutmeg',
    ]);
  });

  test('the sources keep each line as the recipe wrote it', () => {
    const [item] = merge(carrots);
    expect(item!.sources.map((s) => s.raw_text)).toEqual(['4 medium carrots', '2 carrots']);
    // The packaging word is for the list's total, not the line's own unit.
    const [bunch] = merge([
      { name: 'small bunch cilantro', quantity: 1, raw_text: '1 small bunch cilantro' },
    ]);
    expect(bunch!.sources[0]).toMatchObject({ raw_text: '1 small bunch cilantro', unit: null });
  });

  test('an item is filed under the catalog entry for the plain name', () => {
    const catalog = [
      entry({ canonical_name: 'carrot', category: 'Produce', store_id: COSTCO, is_staple: true }),
    ];
    const [item] = merge(carrots, catalog);
    expect(item).toMatchObject({
      name: 'carrot',
      store_id: COSTCO,
      category: 'Produce',
      is_staple: true,
    });
  });

  test('an old catalog entry that kept its size is reached through its alias', () => {
    const catalog = [
      entry({ canonical_name: 'carrot', aliases: ['medium carrot'], category: 'Produce' }),
    ];
    expect(merge([{ name: 'medium carrots', quantity: 1 }], catalog)[0]).toMatchObject({
      name: 'carrot',
      category: 'Produce',
    });
  });

  test('every packaging word a line can be counted in has a plural', () => {
    for (const word of PACKAGING_WORDS) {
      const text = display([{ name: `large ${word} thing`, quantity: 2 }]);
      expect(text, word).toMatch(/^2 \w+s$|^2 bunches$/);
    }
  });

  test('"1 small bunch of cilantro" is filed as cilantro, not "of cilantro"', () => {
    expect(merge([{ name: 'small bunch of cilantro', quantity: 1 }])[0]).toMatchObject({
      name: 'cilantro',
      quantity_display: '1 bunch',
    });
  });

  test('medium grain rice is not medium rice, and small and large curd are two items', () => {
    const items = merge([
      { name: 'medium grain rice', quantity: 1, unit: 'cup' },
      { name: 'rice', quantity: 1, unit: 'cup' },
      { name: 'small curd cottage cheese', quantity: 1, unit: 'cup' },
      { name: 'large curd cottage cheese', quantity: 1, unit: 'cup' },
    ]);
    expect(items.map((i) => i.name)).toEqual([
      'medium grain rice',
      'rice',
      'small curd cottage cheese',
      'large curd cottage cheese',
    ]);
  });

  test('a name with no size or packaging merges exactly as before', () => {
    expect(
      display([
        { name: 'flour', quantity: 2, unit: 'cup' },
        { name: 'flour', quantity: 1, unit: 'cup' },
      ]),
    ).toBe('3 cups');
  });
});

// #76: a liquid's bare oz is a fluid ounce, and its total reads in fl oz.
describe('liquids (#76)', () => {
  const water = entry({ canonical_name: 'water', is_liquid: true });
  const milk = entry({ canonical_name: 'milk', is_liquid: true });

  test('1 cup water + 8 oz water is 16 fl oz', () => {
    const [item] = merge(
      [
        { name: 'water', quantity: 1, unit: 'cup', raw_text: '1 cup water' },
        { name: 'water', quantity: 8, unit: 'oz', raw_text: '8 oz water' },
      ],
      [water],
    );
    expect(item).toMatchObject({
      name: 'water',
      quantity_display: '16 fl oz',
      is_liquid: true,
      quantity: 2,
      unit: 'cup',
    });
  });

  test('8 oz + 8 oz water is 16 fl oz, stored as one total a metric viewer reads in ml', () => {
    const items = merge(
      [
        { name: 'water', quantity: 8, unit: 'oz' },
        { name: 'water', quantity: 8, unit: 'oz' },
      ],
      [water],
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ quantity: 16, unit: 'fl oz', quantity_display: '16 fl oz' });
    expect(itemQuantity(items[0]!, 'metric')).toBe('473 ml');
    expect(itemQuantity(items[0]!, 'us')).toBe('16 fl oz');
  });

  test('2 cups milk + 1 quart milk is 48 fl oz: liquids never show in cups or quarts', () => {
    expect(
      display(
        [
          { name: 'milk', quantity: 2, unit: 'cup' },
          { name: 'milk', quantity: 1, unit: 'quart' },
        ],
        [milk],
      ),
    ).toBe('48 fl oz');
  });

  test('a liquid in one unit still reads in fl oz', () => {
    expect(display([{ name: 'milk', quantity: 3, unit: 'cup' }], [milk])).toBe('24 fl oz');
    expect(display([{ name: 'milk', quantity: 1, unit: 'gallon' }], [milk])).toBe('128 fl oz');
  });

  test('1 cup shredded cheddar + 8 oz cheddar stays 1 cup + 8 oz: a solid is never converted', () => {
    const cheddar = entry({ canonical_name: 'cheddar', aliases: ['shredded cheddar'] });
    expect(
      display(
        [
          { name: 'shredded cheddar', quantity: 1, unit: 'cup' },
          { name: 'cheddar', quantity: 8, unit: 'oz' },
        ],
        [cheddar],
      ),
    ).toBe('1 cup + 8 oz');
  });

  test('1 cup flour + 200 g flour stays 1 cup + 200 g', () => {
    expect(
      display([
        { name: 'flour', quantity: 1, unit: 'cup' },
        { name: 'flour', quantity: 200, unit: 'g' },
      ]),
    ).toBe('1 cup + 200 g');
  });

  test('an ingredient with no catalog entry is not a liquid', () => {
    const items = merge([
      { name: 'water', quantity: 1, unit: 'cup' },
      { name: 'water', quantity: 8, unit: 'oz' },
    ]);
    expect(items[0]).toMatchObject({ quantity_display: '1 cup + 8 oz', is_liquid: false });
  });

  test("an entry that is not ticked liquid keeps today's behaviour", () => {
    expect(
      display(
        [
          { name: 'broth', quantity: 1, unit: 'cup' },
          { name: 'broth', quantity: 8, unit: 'oz' },
        ],
        [entry({ canonical_name: 'broth' })],
      ),
    ).toBe('1 cup + 8 oz');
  });

  test('once coconut milk is ticked liquid, its bare oz lines merge with its cups', () => {
    const lines = [
      { name: 'coconut milk', quantity: 1, unit: 'cup' },
      { name: 'coconut milk', quantity: 14, unit: 'oz' },
    ];
    expect(display(lines, [entry({ canonical_name: 'coconut milk' })])).toBe('1 cup + 14 oz');
    expect(display(lines, [entry({ canonical_name: 'coconut milk', is_liquid: true })])).toBe(
      '22 fl oz',
    );
  });

  test('only a bare oz is read as fluid; a weight stays its own part', () => {
    const items = merge(
      [
        { name: 'honey', quantity: 1, unit: 'cup' },
        { name: 'honey', quantity: 1, unit: 'lb' },
        { name: 'honey', quantity: 8, unit: 'fl oz' },
      ],
      [entry({ canonical_name: 'honey', is_liquid: true })],
    );
    expect(items[0]!.quantity_display).toBe('16 fl oz + 1 lb');
  });

  test('a liquid counted in cans keeps its count as a part', () => {
    const items = merge(
      [
        { name: 'broth', quantity: 1, unit: 'can' },
        { name: 'broth', quantity: 8, unit: 'oz' },
      ],
      [entry({ canonical_name: 'broth', is_liquid: true })],
    );
    expect(items[0]!.quantity_display).toBe('1 can + 8 fl oz');
  });

  test('a metric liquid reads in ml, then l', () => {
    expect(display([{ name: 'milk', quantity: 500, unit: 'ml' }], [milk])).toBe('500 ml');
    expect(display([{ name: 'milk', quantity: 1.5, unit: 'l' }], [milk])).toBe('1.5 l');
  });

  test('the sources keep each line as the recipe wrote it', () => {
    const [item] = merge(
      [
        { name: 'water', quantity: 1, unit: 'cup', raw_text: '1 cup water' },
        { name: 'water', quantity: 8, unit: 'oz', raw_text: '8 oz water' },
      ],
      [water],
    );
    expect(item!.sources.map((s) => [s.raw_text, s.quantity, s.unit])).toEqual([
      ['1 cup water', 1, 'cup'],
      ['8 oz water', 8, 'oz'],
    ]);
  });

  test('the purchase hint still works from the total: 64 fl oz of milk is half a gallon', () => {
    const halfGallon = entry({
      canonical_name: 'milk',
      is_liquid: true,
      purchase_unit: 'gallon',
      purchase_size: 0.5,
    });
    const [item] = merge(
      [
        { name: 'milk', quantity: 4, unit: 'cup' },
        { name: 'milk', quantity: 32, unit: 'oz' },
      ],
      [halfGallon],
    );
    expect(item).toMatchObject({
      quantity_display: '64 fl oz',
      purchase_display: '½ gallon, buy 1 half gallon',
    });
  });

  test('a liquid sold by the ounce still gets its purchase hint', () => {
    const soy = entry({
      canonical_name: 'soy sauce',
      is_liquid: true,
      purchase_unit: 'oz',
      purchase_size: 10,
    });
    const [item] = merge([{ name: 'soy sauce', quantity: 8, unit: 'oz' }], [soy]);
    expect(item).toMatchObject({
      quantity_display: '8 fl oz',
      purchase_display: '8 fl oz, buy 1 10 fl oz',
    });
    // A solid sold by the ounce keeps its hint, as it always did.
    const [cheese] = merge(
      [{ name: 'cheddar', quantity: 8, unit: 'oz' }],
      [entry({ canonical_name: 'cheddar', purchase_unit: 'oz', purchase_size: 8 })],
    );
    expect(cheese!.purchase_display).toBe('8 oz, buy 1 8 oz');
  });

  test('a spoonful of a liquid is not turned into a fraction of an ounce', () => {
    const soy = entry({ canonical_name: 'soy sauce', is_liquid: true });
    expect(display([{ name: 'soy sauce', quantity: 1, unit: 'tsp' }], [soy])).toBe('1 tsp');
    expect(
      display(
        [
          { name: 'soy sauce', quantity: 2, unit: 'tbsp' },
          { name: 'soy sauce', quantity: 2, unit: 'tbsp' },
        ],
        [soy],
      ),
    ).toBe('2 fl oz');
  });

  test('a liquid line scaled by the plan keeps its scale', () => {
    expect(display([{ name: 'water', quantity: 8, unit: 'oz', multiplier: 2 }], [water])).toBe(
      '16 fl oz',
    );
  });

  test('is_liquid is on the item only when the catalog says so', () => {
    expect(merge([{ name: 'milk', quantity: 1, unit: 'cup' }], [milk])[0]!.is_liquid).toBe(true);
    expect(merge([{ name: 'milk', quantity: 1, unit: 'cup' }])[0]!.is_liquid).toBe(false);
  });
});
