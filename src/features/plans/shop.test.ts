import { describe, expect, test } from 'vitest';
import {
  aisleGroups,
  aisleTint,
  DEFAULT_AISLE_ORDER,
  groupSources,
  itemQuantity,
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
  const milk = { quantity: 3, unit: 'cup', quantity_display: '3 cups' };

  test('a stored total converts at display time to the viewer units (spec 10)', () => {
    expect(itemQuantity(milk, 'us')).toBe('3 cups');
    expect(itemQuantity(milk, 'metric')).toBe('710 ml');
    expect(itemQuantity({ quantity: 500, unit: 'g', quantity_display: '500 g' }, 'us')).toBe(
      '1.1 lb',
    );
  });

  test('countable, mixed, and hand-edited amounts show as stored', () => {
    expect(itemQuantity({ quantity: 2, unit: null, quantity_display: '2' }, 'metric')).toBe('2');
    const mixed = { quantity: null, unit: null, quantity_display: '1 cup + 200 g' };
    expect(itemQuantity(mixed, 'metric')).toBe('1 cup + 200 g');
    expect(itemQuantity({ quantity: null, unit: null, quantity_display: null }, 'us')).toBeNull();
  });

  test('source lines convert too', () => {
    expect(sourceQuantity({ quantity: 1, unit: 'cup' }, 'metric')).toBe('237 ml');
  });
});
