import { describe, expect, test } from 'vitest';
import type { ShopItem } from './shop';
import {
  addedMessage,
  aisleStorageKey,
  aisleSummary,
  badgeCount,
  inView,
  LIST_MOTION,
  listChanges,
  makeRoomDelay,
  minimizeAisle,
  minimizeAll,
  nameInitial,
  newlyDone,
  openAisle,
  openAll,
  parseAisleState,
  slotMoves,
  toBuy,
} from './listMotion';

const item = (id: string, over: Partial<ShopItem> = {}): ShopItem => ({
  id,
  store_id: 'winco',
  name: id,
  quantity: null,
  unit: null,
  quantity_display: null,
  purchase_display: null,
  category: 'Produce',
  is_checked: false,
  is_skipped: false,
  is_manual: false,
  is_staple: false,
  is_liquid: false,
  is_optional: false,
  sources: [],
  position: 0,
  ...over,
});

const nobody = () => false;

describe('listChanges', () => {
  test('a refetch that changes nothing is no news', () => {
    const list = [item('a'), item('b', { is_checked: true })];
    expect(listChanges(list, [...list], nobody, 'me')).toEqual({ toggles: [], partnerAdds: [] });
  });

  test("a tick that changed with no write of ours pending is the partner's", () => {
    const changes = listChanges(
      [item('a'), item('b', { is_checked: true })],
      [item('a', { is_checked: true }), item('b')],
      nobody,
      'me',
    );
    expect(changes.toggles).toEqual([
      { id: 'a', checked: true, own: false },
      { id: 'b', checked: false, own: false },
    ]);
  });

  test('a tick with a pending write of ours is ours', () => {
    const changes = listChanges(
      [item('a'), item('b')],
      [item('a', { is_checked: true }), item('b', { is_checked: true })],
      (id) => id === 'a',
      'me',
    );
    expect(changes.toggles).toEqual([
      { id: 'a', checked: true, own: true },
      { id: 'b', checked: true, own: false },
    ]);
  });

  test('a new row is news only when somebody else added it', () => {
    const changes = listChanges(
      [item('a')],
      [
        item('a'),
        item('mine', { added_by: 'me' }),
        item('theirs', { added_by: 'them' }),
        item('generated', { added_by: null }),
        item('undone', { added_by: 'them' }),
      ],
      (id) => id === 'undone',
      'me',
    );
    expect(changes.partnerAdds.map((i) => i.id)).toEqual(['theirs']);
  });

  test('a deleted row, a skip and an edit are not toggles', () => {
    const changes = listChanges(
      [item('a'), item('b'), item('c')],
      [item('b', { is_skipped: true }), item('c', { name: 'cee', category: 'Dairy & Eggs' })],
      nobody,
      'me',
    );
    expect(changes).toEqual({ toggles: [], partnerAdds: [] });
  });
});

describe('slotMoves', () => {
  test('a checked row sinks past the unchecked rows; rows below its landing slot stay', () => {
    // x is already checked and sits last. a is checked off and lands above it.
    const moves = slotMoves(['a', 'b', 'c', 'x'], ['b', 'c', 'a', 'x']);
    expect(Object.fromEntries(moves)).toEqual({
      a: { from: 0, to: 2 },
      b: { from: 1, to: 0 },
      c: { from: 2, to: 1 },
    });
    expect(moves.has('x')).toBe(false);
  });

  test('a row that lands where it already is does not move', () => {
    // The last unchecked row with nothing checked below it, and an only row.
    expect(slotMoves(['a', 'b', 'c'], ['a', 'b', 'c']).size).toBe(0);
    expect(slotMoves(['a'], ['a']).size).toBe(0);
  });

  test('unchecking carries the row back up', () => {
    expect(Object.fromEntries(slotMoves(['a', 'b', 'x'], ['a', 'x', 'b']))).toEqual({
      x: { from: 2, to: 1 },
      b: { from: 1, to: 2 },
    });
  });

  test('a new row moves only the rows below it; it has no trip of its own', () => {
    const moves = slotMoves(['a', 'b'], ['a', 'new', 'b']);
    expect(Object.fromEntries(moves)).toEqual({ b: { from: 1, to: 2 } });
  });

  test('a removed row closes the gap', () => {
    expect(Object.fromEntries(slotMoves(['a', 'b', 'c'], ['a', 'c']))).toEqual({
      c: { from: 2, to: 1 },
    });
  });
});

describe('makeRoomDelay', () => {
  const { lift, carry, makeRoom } = LIST_MOTION;

  test('a single row in the way steps aside as the carried row is halfway', () => {
    expect(makeRoomDelay(0, 1)).toBe(lift + carry / 2 - makeRoom / 2);
  });

  test('rows step aside one after another, in the order they are reached', () => {
    const delays = [0, 1, 2, 3].map((i) => makeRoomDelay(i, 4));
    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
    expect(new Set(delays).size).toBe(4);
  });

  test('nothing moves before the lift is over, or is still moving after the carry', () => {
    for (const count of [1, 2, 5, 30]) {
      for (let i = 0; i < count; i++) {
        const delay = makeRoomDelay(i, count);
        expect(delay).toBeGreaterThanOrEqual(lift);
        expect(delay + makeRoom).toBeLessThanOrEqual(lift + carry);
      }
    }
  });

  test('the first and last rows mirror each other around the middle of the carry', () => {
    const middle = lift + carry / 2 - makeRoom / 2;
    expect(makeRoomDelay(0, 3) - middle).toBeCloseTo(middle - makeRoomDelay(2, 3), 0);
  });
});

describe('inView', () => {
  const viewport = { top: 0, bottom: 700 };
  test('a row between the top and the nav pill is in view', () => {
    expect(inView({ top: 100, bottom: 152 }, viewport)).toBe(true);
  });
  test('a row scrolled off the top is not', () => {
    expect(inView({ top: -80, bottom: -28 }, viewport)).toBe(false);
  });
  test('a row behind the nav pill is not', () => {
    expect(inView({ top: 700, bottom: 752 }, viewport)).toBe(false);
  });
});

describe('names', () => {
  test('the initial is the first letter, upper-cased', () => {
    expect(nameInitial('  sam ')).toBe('S');
    expect(nameInitial('Élodie')).toBe('É');
  });
  test('no name, no initial, and the message says Someone', () => {
    expect(nameInitial(null)).toBe('');
    expect(nameInitial('  ')).toBe('');
    expect(addedMessage(undefined, 'limes')).toBe('Someone added limes');
    expect(addedMessage('Sam', 'limes')).toBe('Sam added limes');
  });
});

describe('aisle state', () => {
  const produce = {
    key: 'winco|Produce',
    items: [item('a'), item('b', { is_checked: true }), item('c', { is_skipped: true })],
  };
  const dairy = { key: 'winco|Dairy & Eggs', items: [item('m')] };

  test('to buy means neither ticked nor skipped', () => {
    expect(produce.items.map(toBuy)).toEqual([true, false, false]);
  });

  test('a folded aisle says how many are left, or Done', () => {
    expect(aisleSummary(produce.items)).toBe('1 left');
    expect(aisleSummary([item('a'), item('d')])).toBe('2 left');
    expect(aisleSummary([item('b', { is_checked: true })])).toBe('Done');
  });

  test('minimizing remembers what was to buy; opening forgets it', () => {
    const folded = minimizeAisle({}, produce);
    expect(folded).toEqual({ 'winco|Produce': ['a'] });
    expect(openAisle(folded, produce.key)).toEqual({});
    // Opening an open aisle, and folding a folded one, change nothing.
    expect(openAisle({}, produce.key)).toEqual({});
    expect(minimizeAisle(folded, { ...produce, items: [] })).toBe(folded);
  });

  test('the badge counts rows to buy now that were not to buy when folded', () => {
    const folded = minimizeAisle({}, produce)[produce.key]!;
    expect(badgeCount(folded, produce.items)).toBe(0);
    // Somebody adds one, and b is un-ticked.
    const later = [item('a'), item('b'), item('c', { is_skipped: true }), item('new')];
    expect(badgeCount(folded, later)).toBe(2);
    // The new one is ticked off again: the count drops.
    expect(badgeCount(folded, [later[0]!, later[1]!, item('new', { is_checked: true })])).toBe(1);
    // And b is deleted: nothing left to flag.
    expect(badgeCount(folded, [later[0]!, item('new', { is_checked: true })])).toBe(0);
  });

  test('a row that was to buy when folded is not flagged for being un-ticked later', () => {
    const folded = minimizeAisle({}, produce)[produce.key]!;
    expect(badgeCount(folded, [item('a', { is_checked: true })])).toBe(0);
    expect(badgeCount(folded, [item('a')])).toBe(0);
  });

  test('minimize all folds every aisle from now; open all clears them', () => {
    const one = minimizeAisle({}, produce);
    const all = minimizeAll(one, [produce, dairy]);
    expect(all).toEqual({ 'winco|Produce': ['a'], 'winco|Dairy & Eggs': ['m'] });
    // Another store's folded aisle is left alone by this store's Open all.
    const other = { ...all, 'costco|Produce': [] };
    expect(openAll(other, [produce, dairy])).toEqual({ 'costco|Produce': [] });
  });

  test('the saved state survives a round trip, and anything else reads as all open', () => {
    const state = minimizeAll({}, [produce, dairy]);
    expect(parseAisleState(JSON.stringify(state))).toEqual(state);
    expect(parseAisleState(null)).toEqual({});
    expect(parseAisleState('not json')).toEqual({});
    expect(parseAisleState('[1,2]')).toEqual({});
    expect(parseAisleState('{"a":"b","c":["x"],"d":[1]}')).toEqual({ c: ['x'] });
  });

  test('the state is stored per plan, so a new week starts open', () => {
    expect(aisleStorageKey('plan-1')).not.toBe(aisleStorageKey('plan-2'));
  });
});

describe('newlyDone', () => {
  test('an aisle whose last row was just ticked off is newly done', () => {
    expect(newlyDone({ p: 1, d: 2 }, { p: 0, d: 1 })).toEqual(['p']);
  });
  test('an aisle that was already done is not: opened by hand, it stays open', () => {
    expect(newlyDone({ p: 0 }, { p: 0 })).toEqual([]);
  });
  test('it fires again only after the aisle gains a row and that row is ticked off', () => {
    expect(newlyDone({ p: 0 }, { p: 1 })).toEqual([]);
    expect(newlyDone({ p: 1 }, { p: 0 })).toEqual(['p']);
  });
  test('an aisle seen for the first time already done is not newly done', () => {
    expect(newlyDone({}, { p: 0 })).toEqual([]);
  });
});
