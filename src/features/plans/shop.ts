// Shopping mode view logic (spec 4.8). Pure: the plan's items and a store's
// aisle order in, what a store tab shows out.
import { formatLiquid, formatQuantity, isMeasured, systemOf, type UnitSystem } from '@/lib/units';

export interface ItemSource {
  recipe_id: string;
  version_id: string;
  title: string;
  raw_text: string;
  quantity: number | null;
  unit: string | null;
}

export interface ShopItem {
  id: string;
  store_id: string | null;
  name: string;
  /** The stored total behind quantity_display; null once edited by hand or mixed ("1 cup + 200 g"). */
  quantity: number | null;
  unit: string | null;
  quantity_display: string | null;
  purchase_display: string | null;
  category: string;
  is_checked: boolean;
  is_skipped: boolean;
  is_manual: boolean;
  is_staple: boolean;
  /** A liquid: its total reads in fl oz or ml, never cups (#76). */
  is_liquid: boolean;
  is_optional: boolean;
  sources: ItemSource[];
  position: number;
}

/** Spec 4.8 / 12: the twelve default aisles, in the household's starting order. */
export const DEFAULT_AISLE_ORDER = [
  'Produce',
  'Meat & Seafood',
  'Dairy & Eggs',
  'Bakery',
  'Deli',
  'Frozen',
  'Pantry',
  'Canned',
  'Spices',
  'Beverages',
  'Household',
  'Other',
];

const AISLE_TINTS: Record<string, string> = {
  Produce: 'bg-aisle-produce',
  'Meat & Seafood': 'bg-aisle-meat',
  'Dairy & Eggs': 'bg-aisle-dairy',
  Bakery: 'bg-aisle-bakery',
  Deli: 'bg-aisle-deli',
  Frozen: 'bg-aisle-frozen',
  Pantry: 'bg-aisle-pantry',
  Canned: 'bg-aisle-canned',
  Spices: 'bg-aisle-spices',
  Beverages: 'bg-aisle-beverages',
  Household: 'bg-aisle-household',
  Other: 'bg-aisle-other',
};

/** Spec 12: an aisle the user adds (not in the palette above) gets plain `surface`. */
export function aisleTint(category: string): string {
  return AISLE_TINTS[category] ?? 'bg-aisle-other';
}

export interface StoreCounts {
  total: number;
  remaining: number;
}

/** "9 of 20" per store tab (4.8): remaining excludes checked and skipped rows. */
export function storeCounts(items: ShopItem[], storeId: string): StoreCounts {
  const mine = items.filter((i) => i.store_id === storeId);
  return {
    total: mine.length,
    remaining: mine.filter((i) => !i.is_checked && !i.is_skipped).length,
  };
}

/** Checked rows sink to the bottom of their group (4.8); ties keep list order. */
function rowOrder(a: ShopItem, b: ShopItem): number {
  if (a.is_checked !== b.is_checked) return a.is_checked ? 1 : -1;
  return a.position - b.position;
}

export interface AisleGroup {
  category: string;
  tint: string;
  items: ShopItem[];
}

/**
 * One store's items grouped by aisle in that store's `aisle_order`, with any
 * category the order doesn't name appended after it. Empty groups are
 * dropped (4.8: "groups with no items are hidden").
 */
export function aisleGroups(
  items: ShopItem[],
  storeId: string,
  aisleOrder: string[],
): AisleGroup[] {
  const mine = items.filter((i) => i.store_id === storeId);
  const extra = [...new Set(mine.map((i) => i.category))].filter((c) => !aisleOrder.includes(c));
  return [...aisleOrder, ...extra]
    .map((category) => ({
      category,
      tint: aisleTint(category),
      items: mine.filter((i) => i.category === category).sort(rowOrder),
    }))
    .filter((g) => g.items.length > 0);
}

/** The collapsed staples summary at the top of a store tab (4.8), same order as the aisles. */
export function staples(items: ShopItem[], storeId: string): ShopItem[] {
  return items.filter((i) => i.store_id === storeId && i.is_staple).sort(rowOrder);
}

export interface SourceGroup {
  recipe_id: string;
  version_id: string;
  title: string;
  entries: ItemSource[];
}

/** Item sources page (4.8): one group per recipe, in first-seen order. */
export function groupSources(sources: ItemSource[]): SourceGroup[] {
  const groups: SourceGroup[] = [];
  const byRecipe = new Map<string, SourceGroup>();
  for (const source of sources) {
    let group = byRecipe.get(source.recipe_id);
    if (!group) {
      group = {
        recipe_id: source.recipe_id,
        version_id: source.version_id,
        title: source.title,
        entries: [],
      };
      byRecipe.set(source.recipe_id, group);
      groups.push(group);
    }
    group.entries.push(source);
  }
  return groups;
}

/** A source line's scaled amount as the sources page shows it ("1", "3 tbsp"). */
export function sourceQuantity(
  source: Pick<ItemSource, 'quantity' | 'unit'>,
  system: UnitSystem = systemOf(source.unit),
): string | null {
  if (source.quantity === null) return null;
  return formatQuantity(source.quantity, source.unit, system);
}

/**
 * P2-11: a list row's amount in the viewer's unit system, converted at
 * display time from the stored total (spec 4.7). Countable, mixed, and
 * hand-edited amounts have no measured total and show as stored.
 */
export function itemQuantity(
  item: Pick<ShopItem, 'quantity' | 'unit' | 'quantity_display' | 'is_liquid'>,
  system: UnitSystem,
): string | null {
  if (item.quantity === null || !isMeasured(item.unit)) return item.quantity_display;
  // A liquid stays in fl oz (US) or ml / l (metric) whatever it was stored in (#76).
  if (item.is_liquid) return formatLiquid(item.quantity, item.unit, system);
  return formatQuantity(item.quantity, item.unit, system);
}
