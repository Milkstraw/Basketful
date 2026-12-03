// #144, docs/specs/144-live-list-motion.md: the timers and the elements behind
// the shopping list's motion. listMotion.ts decides what changed and where
// rows go; this holds a row in place, carries it, and remembers which aisles
// are folded away on this phone.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { toast } from 'sonner';
import {
  LIST_MOTION,
  MOVE_MS,
  addedMessage,
  aisleStorageKey,
  inView,
  listChanges,
  makeRoomDelay,
  minimizeAisle,
  minimizeAll,
  nameInitial,
  newlyDone,
  openAisle,
  openAll,
  parseAisleState,
  remaining,
  slotMoves,
  type Aisle,
  type AisleState,
  type Toggle,
} from './listMotion';
import type { ShopItem, SortChecked } from './shop';
import { pendingMutations } from './shopApi';

/** What one row is showing on top of its own state. */
export interface RowFx {
  /** Olive: the other person ticked or un-ticked it. Blush: they added it. */
  wash?: 'olive' | 'blush';
  /** The adder's initial, on a row the other person added. */
  initial?: string;
  /** Its hold has ended and it is being carried to its slot. */
  lift?: boolean;
}

/**
 * Rows this device is about to change by a write that comes back as a refetch
 * rather than a tap (a quick-add that un-ticks a row, an undo). Kept beside
 * shopApi's `pendingMutations`, which answers the same question for taps. A
 * mark is dropped when its change arrives as a toggle, and otherwise after
 * OWN_MARK_MS: an undo comes back as a new row and a failed write never comes
 * back at all, and a mark left behind would pass the partner's next change to
 * that row off as yours.
 */
const ownMarks = new Map<string, ReturnType<typeof setTimeout>>();
/** Long enough for a slow write and its refetch; short enough not to hide the partner. */
const OWN_MARK_MS = 15_000;

export function markOwn(id: string | null | undefined) {
  if (!id) return;
  clearTimeout(ownMarks.get(id));
  ownMarks.set(
    id,
    setTimeout(() => ownMarks.delete(id), OWN_MARK_MS),
  );
}

function clearOwn(id: string) {
  clearTimeout(ownMarks.get(id));
  ownMarks.delete(id);
}

/** One toggle and what the row does about it. */
type Step = Toggle & { step: 'hold' | 'stay' | 'turn' };
interface News {
  steps: Step[];
  partnerAdds: ShopItem[];
}
/** How many other weeks' folded aisles to keep on the phone before clearing them out. */
const MAX_AISLE_KEYS = 8;
/** How often a done aisle looks to see whether its rows have come to rest. */
const SETTLE_POLL_MS = 150;

function reducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** The part of the window a row can be seen in: down to the nav pill, when it sits at the bottom. */
function visibleBand(): { top: number; bottom: number } {
  const pill = document.querySelector('[data-nav-pill]')?.getBoundingClientRect();
  const atBottom = pill && pill.width > pill.height;
  return { top: 0, bottom: atBottom ? pill.top : window.innerHeight };
}

function readAisles(planId: string | undefined): AisleState {
  if (!planId) return {};
  try {
    return parseAisleState(localStorage.getItem(aisleStorageKey(planId)));
  } catch {
    return {};
  }
}

export function useListMotion<A extends Aisle>({
  planId,
  items,
  me,
  names,
  aisles,
}: {
  planId: string | undefined;
  items: ShopItem[] | undefined;
  /** This user's id: a row they added is never shown as the partner's. */
  me: string | undefined;
  /** Display names by user id. */
  names: Record<string, string> | undefined;
  /** The open store tab's aisles, in order. */
  aisles: (held: SortChecked) => A[];
}) {
  /** Rows kept in their old slot: id -> the checked state they still sort as. */
  const [held, setHeld] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [fx, setFx] = useState<Readonly<Record<string, RowFx>>>({});
  const [saved, setSaved] = useState<{ planId: string | undefined; state: AisleState }>(() => ({
    planId,
    state: readAisles(planId),
  }));
  // A different week: its own saved aisles, or none, which is every aisle open.
  if (saved.planId !== planId) setSaved({ planId, state: readAisles(planId) });
  const folded = saved.planId === planId ? saved.state : {};

  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const holdTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const liftTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const washTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const later = useCallback((fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      fn();
    }, ms);
    timers.current.add(timer);
    return timer;
  }, []);

  useEffect(() => {
    const all = timers.current;
    const holds = holdTimers.current;
    const lifts = liftTimers.current;
    return () => {
      for (const timer of [...all, ...holds.values(), ...lifts.values()]) clearTimeout(timer);
    };
  }, []);

  const patchFx = useCallback((id: string, patch: RowFx) => {
    setFx((current) => {
      const next = { ...current[id], ...patch };
      const rest = { ...current };
      if (!next.wash && !next.initial && !next.lift) delete rest[id];
      else rest[id] = next;
      return rest;
    });
  }, []);

  /** Sets a carried row down once its trip is over, counting from now. */
  const settle = useCallback(
    (id: string) => {
      clearTimeout(liftTimers.current.get(id));
      liftTimers.current.set(
        id,
        setTimeout(() => {
          liftTimers.current.delete(id);
          patchFx(id, { lift: false });
        }, MOVE_MS),
      );
    },
    [patchFx],
  );

  const lift = useCallback(
    (id: string) => {
      patchFx(id, { lift: true });
      settle(id);
    },
    [patchFx, settle],
  );

  const sortChecked = useCallback<SortChecked>(
    (item) => held.get(item.id) ?? item.is_checked,
    [held],
  );
  const groups = aisles(sortChecked);

  // The newest of everything, for timers that fire long after the render that set them.
  const latest = useRef({ planId, held, fx, groups, folded, names });
  useLayoutEffect(() => {
    latest.current = { planId, held, fx, groups, folded, names };
  });

  // What changed since the list was last rendered, and whose change it was.
  // Worked out during render, not in an effect: a row has to be held in the
  // same pass that would otherwise re-sort it, or every aisle plays the move
  // and then takes it back.
  const [seen, setSeen] = useState({ planId, items });
  const [news, setNews] = useState<News | null>(null);
  if (seen.planId !== planId || seen.items !== items) {
    setSeen({ planId, items });
    if (items && seen.items && seen.planId === planId) {
      const isOwn = (id: string) => pendingMutations.has(id) || ownMarks.has(id);
      const { toggles, partnerAdds } = listChanges(seen.items, items, isOwn, me);
      const holding = new Map(held);
      const steps = toggles.map((toggle): Step => {
        // Tapped again before it moved: it is back where it sorts, so it stays.
        if (holding.delete(toggle.id)) return { ...toggle, step: 'stay' };
        // Tapped again mid-flight: the new state wins now, from where the row is.
        if (fx[toggle.id]?.lift) return { ...toggle, step: 'turn' };
        holding.set(toggle.id, !toggle.checked);
        return { ...toggle, step: 'hold' };
      });
      // The other phone's doing shows from the first frame.
      const marks: Record<string, RowFx> = {};
      for (const { id, own } of steps) if (!own) marks[id] = { ...fx[id], wash: 'olive' };
      for (const item of partnerAdds) {
        const initial = nameInitial(item.added_by ? names?.[item.added_by] : undefined);
        marks[item.id] = { wash: 'blush', initial: initial || undefined };
      }
      if (steps.length) setHeld(holding);
      if (steps.length || partnerAdds.length) {
        setFx({ ...fx, ...marks });
        setNews({ steps, partnerAdds });
      }
    }
  }

  // The timers and the messages that go with that news.
  useLayoutEffect(() => {
    if (!news) return;
    for (const { id, own, step } of news.steps) {
      clearOwn(id);
      if (!own) {
        clearTimeout(washTimers.current.get(id));
        washTimers.current.set(
          id,
          later(() => patchFx(id, { wash: undefined }), LIST_MOTION.wash),
        );
      }
      clearTimeout(holdTimers.current.get(id));
      holdTimers.current.delete(id);
      if (step === 'turn') settle(id);
      if (step !== 'hold') continue;
      holdTimers.current.set(
        id,
        setTimeout(
          () => {
            holdTimers.current.delete(id);
            setHeld((current) => new Map([...current].filter(([key]) => key !== id)));
            lift(id);
          },
          own ? LIST_MOTION.holdOwn : LIST_MOTION.holdPartner,
        ),
      );
    }

    for (const item of news.partnerAdds) {
      const name = item.added_by ? latest.current.names?.[item.added_by] : undefined;
      later(() => patchFx(item.id, { wash: undefined }), LIST_MOTION.highlight);
      later(() => patchFx(item.id, { initial: undefined }), LIST_MOTION.initial);
      // The row is already in the document if it is on this store's tab. In a
      // folded aisle the badge says it; out of sight, a message does.
      const row = [...document.querySelectorAll<HTMLElement>('[data-row-id]')].find(
        (el) => el.dataset.rowId === item.id,
      );
      if (row?.closest('[data-aisle-folded]')) continue;
      if (row && inView(row.getBoundingClientRect(), visibleBand())) continue;
      toast(addedMessage(name, item.name), {
        duration: LIST_MOTION.message,
        position: 'top-center',
      });
    }
  }, [news, patchFx, later, lift, settle]);

  // ---- Aisles ----

  useEffect(() => {
    if (!saved.planId) return;
    try {
      const key = aisleStorageKey(saved.planId);
      if (Object.keys(saved.state).length) localStorage.setItem(key, JSON.stringify(saved.state));
      else localStorage.removeItem(key);
      // Done aisles fold themselves, so most weeks leave a key behind.
      // ponytail: no dates in the key, so past MAX_AISLE_KEYS everything but
      // this week goes; store a timestamp if the neighbouring weeks ever matter.
      const stale = Object.keys(localStorage).filter(
        (k) => k.startsWith(aisleStorageKey('')) && k !== key,
      );
      if (stale.length >= MAX_AISLE_KEYS) stale.forEach((k) => localStorage.removeItem(k));
    } catch {
      // Private mode or a full disk: the aisles still fold for this visit.
    }
  }, [saved]);

  const updateAisles = useCallback((change: (state: AisleState) => AisleState) => {
    setSaved((current) => ({ ...current, state: change(current.state) }));
  }, []);

  const toggleAisle = useCallback(
    (aisle: Aisle) =>
      updateAisles((state) =>
        aisle.key in state ? openAisle(state, aisle.key) : minimizeAisle(state, aisle),
      ),
    [updateAisles],
  );

  const allFolded = groups.length > 0 && groups.every((group) => group.key in folded);
  const toggleAll = useCallback(
    () =>
      updateAisles((state) => {
        const current = latest.current.groups;
        return current.every((group) => group.key in state)
          ? openAll(state, current)
          : minimizeAll(state, current);
      }),
    [updateAisles],
  );

  // A done aisle folds itself, once its rows have come to rest. Only a change
  // on this week counts: aisle keys are the same every week, and arriving on a
  // week whose aisle is already done is not finishing it.
  const counts = useRef<{ planId: string | undefined; left: Record<string, number> }>({
    planId,
    left: {},
  });
  const closing = useRef(new Set<string>());
  const countsNow = Object.fromEntries(groups.map((group) => [group.key, remaining(group.items)]));
  const countsKey = JSON.stringify(countsNow);
  useEffect(() => {
    const before = counts.current;
    counts.current = { planId, left: countsNow };
    const done = before.planId === planId ? newlyDone(before.left, countsNow) : [];
    for (const key of done) {
      if (closing.current.has(key)) continue;
      closing.current.add(key);
      const stillDone = () => {
        if (latest.current.planId !== planId) return undefined;
        const aisle = latest.current.groups.find((group) => group.key === key);
        return aisle && remaining(aisle.items) === 0 && !(key in latest.current.folded)
          ? aisle
          : undefined;
      };
      const busy = (aisle: Aisle) =>
        aisle.items.some(
          (item) => latest.current.held.has(item.id) || latest.current.fx[item.id]?.lift,
        );
      const watch = () => {
        const aisle = stillDone();
        if (!aisle) return void closing.current.delete(key);
        if (busy(aisle)) return void later(watch, SETTLE_POLL_MS);
        later(() => {
          const settled = stillDone();
          if (settled && busy(settled)) return void later(watch, SETTLE_POLL_MS);
          closing.current.delete(key);
          if (settled) updateAisles((state) => minimizeAisle(state, settled));
        }, LIST_MOTION.autoMinimize);
      };
      watch();
    }
    // countsNow is rebuilt every render; its serialised form is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countsKey, planId, later, updateAisles]);

  return { groups, fx, folded, toggleAisle, toggleAll, allFolded, markOwn };
}

const LIFT_SHADOW = '0 0 0 8px var(--color-surface), 0 10px 28px rgba(30, 27, 24, 0.18)';
const NO_SHADOW = '0 0 0 8px transparent, 0 0 0 rgba(30, 27, 24, 0)';

/**
 * Plays the rows of one aisle from their old slots to their new ones. React
 * has already reordered them, so the document order is right for a screen
 * reader and the keyboard from the first frame; each row that changed slot is
 * drawn back where it was and let go. A row still in flight starts from where
 * it is, not from where it was headed.
 *
 * `order` is the rows' ids as rendered. Rows carry `data-row-id`, and
 * `data-lift` while they are the one being carried.
 */
export function useRowMoves(ref: RefObject<HTMLElement | null>, order: string[]) {
  const before = useRef<{ order: string[]; tops: Map<string, number> }>({
    order: [],
    tops: new Map(),
  });
  const flying = useRef(new Map<string, Animation>());

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const rows = new Map(
      [...root.querySelectorAll<HTMLElement>('[data-row-id]')].map((el) => [el.dataset.rowId!, el]),
    );
    const tops = new Map(order.map((id) => [id, rows.get(id)?.offsetTop ?? 0]));
    const moves = slotMoves(before.current.order, order);
    const wasAt = before.current.tops;
    before.current = { order, tops };
    if (!moves.size || typeof root.animate !== 'function') return;

    const reduced = reducedMotion();
    // The one row being carried, when there is exactly one: the rows in its
    // way step aside as it reaches them. Anything else (a new row pushing the
    // rest down, two rows carried at once) slides as a block.
    const lifted = [...moves].filter(([id]) => rows.get(id)?.hasAttribute('data-lift'));
    const carried = lifted.length === 1 ? lifted[0]![1] : undefined;
    const inTheWay = carried ? Math.abs(carried.to - carried.from) : 0;
    for (const id of moves.keys()) {
      const el = rows.get(id);
      const from = wasAt.get(id);
      if (!el || from === undefined) continue;
      const inFlight = flying.current.get(id);
      const offset = inFlight ? new DOMMatrix(getComputedStyle(el).transform).m42 : 0;
      inFlight?.cancel();
      const delta = from + offset - (tops.get(id) ?? 0);
      if (Math.abs(delta) < 1) continue;

      const here = `translateY(${delta}px)`;
      let animation: Animation;
      if (reduced) {
        // Nothing travels: the row fades in where it now belongs.
        animation = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
      } else if (el.hasAttribute('data-lift')) {
        animation = el.animate(
          [
            { transform: `${here} scale(1)`, boxShadow: NO_SHADOW, backgroundColor: 'transparent' },
            {
              transform: `${here} scale(1.03)`,
              boxShadow: LIFT_SHADOW,
              backgroundColor: 'var(--color-surface)',
              offset: LIST_MOTION.lift / MOVE_MS,
              easing: 'ease-in-out',
            },
            {
              transform: 'translateY(0) scale(1.03)',
              boxShadow: LIFT_SHADOW,
              backgroundColor: 'var(--color-surface)',
              offset: (LIST_MOTION.lift + LIST_MOTION.carry) / MOVE_MS,
            },
            {
              transform: 'translateY(0) scale(1)',
              boxShadow: NO_SHADOW,
              backgroundColor: 'transparent',
            },
          ],
          { duration: MOVE_MS },
        );
      } else {
        // Making room. How far along the carried row's path this one sat.
        const slot = moves.get(id)!.from;
        const reached = carried
          ? carried.to > carried.from
            ? slot - carried.from - 1
            : carried.from - 1 - slot
          : -1;
        const aside = reached >= 0 && reached < inTheWay;
        animation = el.animate([{ transform: here }, { transform: 'translateY(0)' }], {
          duration: aside ? LIST_MOTION.makeRoom : LIST_MOTION.carry,
          delay: aside ? makeRoomDelay(reached, inTheWay) : lifted.length ? LIST_MOTION.lift : 0,
          easing: 'ease-in-out',
          fill: 'backwards',
        });
      }
      flying.current.set(id, animation);
      const done = () => {
        if (flying.current.get(id) === animation) flying.current.delete(id);
      };
      animation.finished.then(done, done);
    }
  });
}
