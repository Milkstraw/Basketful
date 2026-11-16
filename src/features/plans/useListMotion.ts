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

/** How long a write this device marked as its own stays its own. */
const OWN_MARK_MS = 15_000;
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
  const pill = document.querySelector('nav')?.getBoundingClientRect();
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
  const ownMarks = useRef(new Map<string, number>());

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

  /** A write this device is about to make that will arrive as a refetch, not a tap. */
  const markOwn = useCallback((id: string | null | undefined) => {
    if (id) ownMarks.current.set(id, Date.now() + OWN_MARK_MS);
  }, []);

  const lift = useCallback(
    (id: string) => {
      patchFx(id, { lift: true });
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

  const sortChecked = useCallback<SortChecked>(
    (item) => held.get(item.id) ?? item.is_checked,
    [held],
  );
  const groups = aisles(sortChecked);

  // The newest of everything, for timers that fire long after the render that set them.
  const latest = useRef({ held, fx, groups, folded });
  useLayoutEffect(() => {
    latest.current = { held, fx, groups, folded };
  });

  // What changed since the list was last seen, and whose change it was. A
  // layout effect, so a row is held before the browser can paint it in its
  // new slot.
  const seen = useRef<{ planId: string | undefined; items: ShopItem[] | undefined }>({
    planId,
    items,
  });
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { planId, items };
    if (!items || !before.items || before.planId !== planId || before.items === items) return;

    const now = Date.now();
    const isOwn = (id: string) => pendingMutations.has(id) || (ownMarks.current.get(id) ?? 0) > now;
    const { toggles, partnerAdds } = listChanges(before.items, items, isOwn, me);

    for (const { id, checked, own } of toggles) {
      if (!own) {
        patchFx(id, { wash: 'olive' });
        later(() => patchFx(id, { wash: undefined }), LIST_MOTION.wash);
      }
      const holding = holdTimers.current.get(id);
      if (holding) {
        // Tapped again before it moved: it is back where it sorts, so it stays.
        clearTimeout(holding);
        holdTimers.current.delete(id);
        setHeld((current) => new Map([...current].filter(([key]) => key !== id)));
        continue;
      }
      if (liftTimers.current.has(id)) {
        // Tapped again mid-flight: the new state wins now, from where the row is.
        lift(id);
        continue;
      }
      setHeld((current) => new Map(current).set(id, !checked));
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

    for (const item of partnerAdds) {
      const name = item.added_by ? names?.[item.added_by] : undefined;
      patchFx(item.id, { wash: 'blush', initial: nameInitial(name) || undefined });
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
  }, [items, planId, me, names, patchFx, later, lift]);

  // ---- Aisles ----

  useEffect(() => {
    if (!saved.planId) return;
    try {
      const key = aisleStorageKey(saved.planId);
      if (Object.keys(saved.state).length) localStorage.setItem(key, JSON.stringify(saved.state));
      else localStorage.removeItem(key);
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

  // A done aisle folds itself, once its rows have come to rest.
  const counts = useRef<Record<string, number>>({});
  const closing = useRef(new Set<string>());
  const countsNow = Object.fromEntries(groups.map((group) => [group.key, remaining(group.items)]));
  const countsKey = JSON.stringify(countsNow);
  useEffect(() => {
    const done = newlyDone(counts.current, countsNow);
    counts.current = countsNow;
    for (const key of done) {
      if (closing.current.has(key)) continue;
      closing.current.add(key);
      const stillDone = () => {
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
  }, [countsKey, later, updateAisles]);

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
    const carried = [...moves.keys()].some((id) => rows.get(id)?.hasAttribute('data-lift'));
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
        // Making room: one slide, starting as the carried row leaves the ground.
        animation = el.animate([{ transform: here }, { transform: 'translateY(0)' }], {
          duration: LIST_MOTION.carry,
          delay: carried ? LIST_MOTION.lift : 0,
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
