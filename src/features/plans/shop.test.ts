import { describe, expect, test } from 'vitest';
import {
  aisleGroups,
  aisleTint,
  catalogLookup,
  DEFAULT_AISLE_ORDER,
  groupSources,
  itemQuantity,
  needsAisle,
  quickAddPlacement,
  sentenceCase,
  sourceQuantity,
  staples,
  storeCounts,
  type ItemSource,
  type ShopItem,
} from './shop';

let n = 0;
const item = (over: Partial<ShopItem>): ShopItem => ({
  id: `i${++n}`,
  store_id: 'winco',
  name: `item ${n}`,
  quantity: null,
  unit: null,
  quantity_display: null,
  purchase_display: null,
  category: 'Other',
  is_checked: false,
  is_skipped: false,
  is_manual: false,
  is_staple: false,
  is_liquid: false,
  is_optional: false,
  sources: [],
  position: n,
  ...over,
});

describe('storeCounts', () => {
  test('remaining excludes checked and skipped rows, from the other store too', () => {
    const items = [
      item({ store_id: 'winco', is_checked: true }),
      item({ store_id: 'winco', is_skipped: true }),
      item({ store_id: 'winco' }),
      item({ store_id: 'costco' }),
    ];
    expect(storeCounts(items, 'winco')).toEqual({ total: 3, remaining: 1 });
  });
});

describe('aisleGroups', () => {
  test('groups by category in the store aisle order; unlisted categories append after it', () => {
    const items = [
      item({ category: 'Dairy & Eggs', position: 0 }),
      item({ category: 'Produce', position: 1 }),
      item({ category: 'Sundries', position: 2 }),
    ];
    const groups = aisleGroups(items, 'winco', ['Produce', 'Dairy & Eggs']);
    expect(groups.map((g) => g.category)).toEqual(['Produce', 'Dairy & Eggs', 'Sundries']);
  });

  test('empty groups are hidden and items from other stores are excluded', () => {
    const items = [item({ category: 'Produce', store_id: 'costco' })];
    expect(aisleGroups(items, 'winco', DEFAULT_AISLE_ORDER)).toEqual([]);
  });

  test('checked rows sink to the bottom of their group, order otherwise preserved', () => {
    const items = [
      item({ category: 'Produce', position: 0, is_checked: true }),
      item({ category: 'Produce', position: 1 }),
      item({ category: 'Produce', position: 2 }),
    ];
    const [group] = aisleGroups(items, 'winco', DEFAULT_AISLE_ORDER);
    expect(group!.items.map((i) => i.position)).toEqual([1, 2, 0]);
  });

  test('an aisle not in the design palette gets the surface tint', () => {
    expect(aisleTint('Sundries')).toBe('bg-aisle-other');
    expect(aisleTint('Produce')).toBe('bg-aisle-produce');
  });
});

describe('staples', () => {
  test('only staples for the given store, checked ones sunk', () => {
    const items = [
      item({ is_staple: true, is_checked: true, position: 0 }),
      item({ is_staple: true, position: 1 }),
      item({ is_staple: false, position: 2 }),
      item({ is_staple: true, store_id: 'costco', position: 3 }),
    ];
    expect(staples(items, 'winco').map((i) => i.position)).toEqual([1, 0]);
  });
});

describe('groupSources', () => {
  const source = (over: Partial<ItemSource>): ItemSource => ({
    recipe_id: 'r1',
    version_id: 'v1',
    title: 'Weeknight Chili',
    raw_text: '1 onion, diced',
    quantity: 1,
    unit: null,
    ...over,
  });

  test('groups repeated entries from the same recipe under one heading, in first-seen order', () => {
    const groups = groupSources([
      source({ recipe_id: 'r2', title: 'Tacos', raw_text: '1 onion' }),
      source({ recipe_id: 'r1', raw_text: '1 onion, diced' }),
      source({ recipe_id: 'r1', raw_text: '1 more onion' }),
    ]);
    expect(groups.map((g) => g.recipe_id)).toEqual(['r2', 'r1']);
    expect(groups[1]!.entries).toHaveLength(2);
  });
});

describe('sourceQuantity', () => {
  test('a countable line has no unit text; a measured line keeps its unit', () => {
    expect(sourceQuantity({ quantity: 1, unit: null })).toBe('1');
    expect(sourceQuantity({ quantity: 3, unit: 'tbsp' })).toBe('3 tbsp');
    expect(sourceQuantity({ quantity: null, unit: null })).toBeNull();
  });
});

describe('itemQuantity', () => {
  const milk = { quantity: 3, unit: 'cup', quantity_display: '3 cups', is_liquid: false };

  test('a stored total converts at display time to the viewer units (spec 10)', () => {
    expect(itemQuantity(milk, 'us')).toBe('3 cups');
    expect(itemQuantity(milk, 'metric')).toBe('710 ml');
    expect(
      itemQuantity({ quantity: 500, unit: 'g', quantity_display: '500 g', is_liquid: false }, 'us'),
    ).toBe('1.1 lb');
  });

  test('countable, mixed, and hand-edited amounts show as stored', () => {
    expect(
      itemQuantity({ quantity: 2, unit: null, quantity_display: '2', is_liquid: false }, 'metric'),
    ).toBe('2');
    const mixed = {
      quantity: null,
      unit: null,
      quantity_display: '1 cup + 200 g',
      is_liquid: false,
    };
    expect(itemQuantity(mixed, 'metric')).toBe('1 cup + 200 g');
    expect(
      itemQuantity({ quantity: null, unit: null, quantity_display: null, is_liquid: false }, 'us'),
    ).toBeNull();
  });

  // #76: a liquid reads in fl oz, or ml / l, whatever unit its total was stored in.
  describe('a liquid', () => {
    const water = (quantity: number, unit: string) => ({
      quantity,
      unit,
      quantity_display: 'as stored',
      is_liquid: true,
    });

    test('is in fl oz for a US viewer, never cups or quarts', () => {
      expect(itemQuantity(water(16, 'fl oz'), 'us')).toBe('16 fl oz');
      expect(itemQuantity(water(2, 'cup'), 'us')).toBe('16 fl oz');
      expect(itemQuantity(water(6, 'cup'), 'us')).toBe('48 fl oz');
      expect(itemQuantity(water(1, 'gallon'), 'us')).toBe('128 fl oz');
      expect(itemQuantity(water(2, 'tbsp'), 'us')).toBe('1 fl oz');
      expect(itemQuantity(water(3, 'tsp'), 'us')).toBe('1 tbsp');
    });

    test('is in ml, then l, for a metric viewer', () => {
      expect(itemQuantity(water(16, 'fl oz'), 'metric')).toBe('473 ml');
      expect(itemQuantity(water(2, 'cup'), 'metric')).toBe('473 ml');
      expect(itemQuantity(water(1, 'gallon'), 'metric')).toBe('3.79 l');
      expect(itemQuantity(water(250, 'ml'), 'metric')).toBe('250 ml');
    });

    test('stored in ml reads in fl oz for a US viewer', () => {
      expect(itemQuantity(water(473.2, 'ml'), 'us')).toBe('16 fl oz');
    });

    test('a weight or a count on a liquid shows as it always did', () => {
      expect(itemQuantity(water(500, 'g'), 'us')).toBe('1.1 lb');
      expect(itemQuantity({ ...water(2, 'cup'), quantity: null, unit: null }, 'us')).toBe(
        'as stored',
      );
    });

    test('a solid in cups is still rolled up', () => {
      expect(itemQuantity({ ...water(2, 'cup'), is_liquid: false }, 'us')).toBe('2 cups');
      expect(itemQuantity({ ...water(4, 'cup'), is_liquid: false }, 'us')).toBe('1 quart');
    });
  });

  test('source lines convert too', () => {
    expect(sourceQuantity({ quantity: 1, unit: 'cup' }, 'metric')).toBe('237 ml');
  });
});

describe('quick-add placement (#73)', () => {
  const lookup = catalogLookup([
    { canonical_name: 'milk', aliases: [], category: 'Dairy & Eggs' },
    { canonical_name: 'egg', aliases: ['large egg'], category: 'Dairy & Eggs' },
    { canonical_name: 'olive oil', aliases: ['evoo'], category: 'Pantry' },
    { canonical_name: 'twine', aliases: [], category: 'Other' },
  ]);

  test('sentence case changes only the first letter', () => {
    expect(sentenceCase('oat milk')).toBe('Oat milk');
    expect(sentenceCase('OAT MILK')).toBe('OAT MILK');
    expect(sentenceCase('  tomatoes ')).toBe('Tomatoes');
  });

  test('a name the catalog knows lands in its aisle, shown as typed', () => {
    expect(quickAddPlacement('Milk', [], 'winco', lookup)).toEqual({
      name: 'Milk',
      category: 'Dairy & Eggs',
      mergeItemId: null,
    });
  });

  test('plurals and aliases find the entry, and the plural stays in the name', () => {
    expect(quickAddPlacement('eggs', [], 'winco', lookup)).toMatchObject({
      name: 'Eggs',
      category: 'Dairy & Eggs',
    });
    expect(quickAddPlacement('EVOO', [], 'winco', lookup).category).toBe('Pantry');
  });

  test('an unknown name goes to Other', () => {
    expect(quickAddPlacement('tomatoes', [], 'winco', lookup)).toEqual({
      name: 'Tomatoes',
      category: 'Other',
      mergeItemId: null,
    });
  });

  test("a name already on this store's list merges into that row", () => {
    const egg = item({ name: 'Egg', store_id: 'winco', is_checked: true });
    const costcoMilk = item({ name: 'Milk', store_id: 'costco' });
    const items = [costcoMilk, egg];
    expect(quickAddPlacement('Eggs', items, 'winco', lookup).mergeItemId).toBe(egg.id);
    expect(quickAddPlacement('milk', items, 'winco', lookup).mergeItemId).toBeNull();
    expect(quickAddPlacement('milk', items, 'costco', lookup).mergeItemId).toBe(costcoMilk.id);
  });

  test('a typed product keeps its prep and size words: crushed tomatoes are not tomatoes', () => {
    const tomatoes = item({ name: 'tomato', store_id: 'winco' });
    const lookupWithTomato = catalogLookup([
      { canonical_name: 'tomato', aliases: [], category: 'Produce' },
    ]);
    expect(quickAddPlacement('Crushed tomatoes', [tomatoes], 'winco', lookupWithTomato)).toEqual({
      name: 'Crushed tomatoes',
      category: 'Other',
      mergeItemId: null,
    });
    expect(quickAddPlacement('tomatoes', [tomatoes], 'winco', lookupWithTomato).mergeItemId).toBe(
      tomatoes.id,
    );
  });

  test('the aisle chip shows only for manual items in Other that the catalog does not know', () => {
    expect(needsAisle(item({ name: 'Tomatoes', is_manual: true }), lookup)).toBe(true);
    // The catalog knows it, even as Other: picked on purpose.
    expect(needsAisle(item({ name: 'Twine', is_manual: true }), lookup)).toBe(false);
    expect(
      needsAisle(item({ name: 'Tomatoes', is_manual: true, category: 'Produce' }), lookup),
    ).toBe(false);
    expect(needsAisle(item({ name: 'Tomatoes', is_manual: false }), lookup)).toBe(false);
  });
});
