// #144, docs/specs/144-live-list-motion.md: the pure half of the shopping
// list's motion. What changed between two versions of the list and whose
// change it was, which rows change slot, and the state of an aisle that has
// been folded away. No React, no DOM, no Supabase: useListMotion.ts owns the
// timers and the elements.
import type { ShopItem } from './shop';

/**
 * Milliseconds. index.css repeats `wash`, `highlight` and `initial` for its
 * keyframes, and `src/app/inSync.test.ts` fails if the two drift. The fold
 * (460 ms) is CSS only: nothing in script waits for it.
 */
export const LIST_MOTION = {
  /** How long a row stays put after its state changes, before it is carried off. */
  holdOwn: 550,
  holdPartner: 1300,
  lift: 170,
  carry: 460,
  setDown: 220,
  /** One row stepping aside as the carried row passes it. */
  makeRoom: 200,
  /** A partner's check-off washes the row olive for as long as it is held. */
  wash: 1300,
  /** A partner's new row stays blush for this long, and keeps its initial a little longer. */
  highlight: 2600,
  initial: 3000,
  message: 3000,
  /** After its last row has settled, a done aisle waits this long and folds itself. */
  autoMinimize: 500,
} as const;

/** One row's whole trip once its hold ends. */
export const MOVE_MS = LIST_MOTION.lift + LIST_MOTION.carry + LIST_MOTION.setDown;

/** Still something to put in the basket: not ticked, not skipped. */
export function toBuy(item: ShopItem): boolean {
  return !item.is_checked && !item.is_skipped;
}

export interface Toggle {
  id: string;
  checked: boolean;
  /** This device did it: a tap still saving, or a write it marked as its own. */
  own: boolean;
}

export interface ListChanges {
  toggles: Toggle[];
  /** Rows the other person put on the list. A row of your own is not news. */
  partnerAdds: ShopItem[];
}

/**
 * What happened between two versions of the list. A partner's change only ever
 * reaches the screen as a refetch (shopApi drops the realtime payload), and a
 * tap of your own is written to the cache before it is saved, so both arrive
 * the same way: the list is different. Whose change it was is decided here.
 *
 * `isOwn` answers for a row whose tick changed: true while a write of this
 * device is pending for it, or for one it has just marked (a quick-add that
 * un-ticks a row, an undo). A new row is yours when `added_by` says so.
 */
export function listChanges(
  prev: ShopItem[],
  next: ShopItem[],
  isOwn: (id: string) => boolean,
  me: string | undefined,
): ListChanges {
  const before = new Map(prev.map((item) => [item.id, item]));
  const toggles: Toggle[] = [];
  const partnerAdds: ShopItem[] = [];
  for (const item of next) {
    const was = before.get(item.id);
    if (!was) {
      // No author at all (a row from before the column, a generated list) is
      // nobody's news either.
      if (item.added_by && item.added_by !== me && !isOwn(item.id)) partnerAdds.push(item);
    } else if (was.is_checked !== item.is_checked) {
      toggles.push({ id: item.id, checked: item.is_checked, own: isOwn(item.id) });
    }
  }
  return { toggles, partnerAdds };
}

/**
 * Which rows change slot between two orders of one aisle, and from where to
 * where. A row in only one of the two has no trip to make. A checked row that
 * would land where it already is comes back with nothing, so it is never
 * lifted; rows below the landing slot keep their index and are not in the map.
 */
export function slotMoves(
  before: readonly string[],
  after: readonly string[],
): Map<string, { from: number; to: number }> {
  const was = new Map(before.map((id, index) => [id, index]));
  const moves = new Map<string, { from: number; to: number }>();
  after.forEach((id, to) => {
    const from = was.get(id);
    if (from !== undefined && from !== to) moves.set(id, { from, to });
  });
  return moves;
}

/**
 * How long after its hold ends a row in the carried row's way waits before it
 * steps aside: `index` counts the rows in the order the carried row reaches
 * them, of `count` in all. Each one moves as the carried row is over it, so
 * the gap travels with the card. Sliding them all at once, for the whole
 * carry, sent every one of them underneath the card together and left an
 * empty slot behind it.
 *
 * The carry eases in and out, so the card is not halfway at half time for
 * every row: this is the inverse of that curve (smoothstep, which is what
 * ease-in-out very nearly is), centred on the row and kept inside the carry.
 */
export function makeRoomDelay(index: number, count: number): number {
  const { lift, carry, makeRoom } = LIST_MOTION;
  const reached = (index + 0.5) / Math.max(count, 1);
  const at = 0.5 - Math.sin(Math.asin(1 - 2 * reached) / 3);
  const start = lift + carry * at - makeRoom / 2;
  return Math.round(Math.min(Math.max(start, lift), lift + carry - makeRoom));
}

/**
 * Whether a row is where the reader can see it. `viewport.bottom` is the top
 * edge of the nav pill, not of the screen: a row behind the pill is not seen.
 */
export function inView(
  row: { top: number; bottom: number },
  viewport: { top: number; bottom: number },
): boolean {
  return row.bottom > viewport.top && row.top < viewport.bottom;
}

/** The letter in the circle on a partner's new row. Nothing for a missing name. */
export function nameInitial(name: string | null | undefined): string {
  return [...(name?.trim() ?? '')][0]?.toUpperCase() ?? '';
}

export function addedMessage(name: string | null | undefined, item: string): string {
  return `${name?.trim() || 'Someone'} added ${item}`;
}

// ---- Aisles that fold away ------------------------------------------------

/**
 * Which aisles are minimized, on this phone, for one week's plan. The key is
 * `aisleKey`; the value is the ids that were to buy when the aisle was folded.
 * Being in the map is what "minimized" means, and the badge is everything to
 * buy now that is not in that list. Stored per plan, so a new week starts with
 * every aisle open without anything having to reset it.
 */
export type AisleState = Record<string, string[]>;

export const aisleKey = (storeId: string, category: string) => `${storeId}|${category}`;

export const aisleStorageKey = (planId: string) => `basketful:aisles:${planId}`;

/** Anything that is not the shape written by `JSON.stringify(state)` reads as "all open". */
export function parseAisleState(raw: string | null): AisleState {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const state: AisleState = {};
    for (const [key, ids] of Object.entries(value)) {
      if (Array.isArray(ids) && ids.every((id) => typeof id === 'string')) state[key] = ids;
    }
    return state;
  } catch {
    return {};
  }
}

/** An aisle's rows, as `aisleGroups` hands them over. */
export interface Aisle {
  key: string;
  items: ShopItem[];
}

const snapshot = (items: ShopItem[]) => items.filter(toBuy).map((item) => item.id);

/** Folds one aisle. Folding a folded aisle keeps the count it already has. */
export function minimizeAisle(state: AisleState, aisle: Aisle): AisleState {
  if (aisle.key in state) return state;
  return { ...state, [aisle.key]: snapshot(aisle.items) };
}

/** Opens one aisle, which is also what clears its badge. */
export function openAisle(state: AisleState, key: string): AisleState {
  if (!(key in state)) return state;
  const next = { ...state };
  delete next[key];
  return next;
}

/** Every aisle given, each counting its badge from now. */
export function minimizeAll(state: AisleState, aisles: Aisle[]): AisleState {
  return aisles.reduce(minimizeAisle, state);
}

export function openAll(state: AisleState, aisles: Aisle[]): AisleState {
  return aisles.reduce((s, aisle) => openAisle(s, aisle.key), state);
}

/** How many rows are still to buy. */
export function remaining(items: ShopItem[]): number {
  return items.filter(toBuy).length;
}

/** What a folded aisle's header says. */
export function aisleSummary(items: ShopItem[]): string {
  const left = remaining(items);
  return left ? `${left} left` : 'Done';
}

/**
 * The number on a folded aisle: rows to buy now that were not to buy when it
 * was folded. Added and un-ticked rows count; ticking one off again, or
 * deleting it, takes it back off.
 */
export function badgeCount(folded: readonly string[], items: ShopItem[]): number {
  const known = new Set(folded);
  return items.filter((item) => toBuy(item) && !known.has(item.id)).length;
}

/**
 * The aisles that have just run out of things to buy. It is the change that
 * counts, not the state: an aisle that was already done (one opened by hand to
 * look, or done when the list loaded) is not in the answer, so it stays open
 * until it next gains a row and that row is ticked off.
 */
export function newlyDone(
  before: Readonly<Record<string, number>>,
  now: Readonly<Record<string, number>>,
): string[] {
  return Object.keys(now).filter((key) => now[key] === 0 && (before[key] ?? 0) > 0);
}
