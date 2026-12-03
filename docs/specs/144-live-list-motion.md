# #144 — Shopping list: animated check-offs, live changes, aisles that minimize

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#144](https://github.com/Milkstraw/Grocery-List/issues/144) |
| **Spec**       | `PLAN.md` §4.8 (shopping mode), §12 (design) |
| **Migration**  | none                                   |
| **Depends on** | #142 (same branch): content arriving after a skeleton fades, it does not rise |
| **Blocks**     | nothing                                |
| **Status**     | Done                                   |

## Context

When either person checks an item off or adds one, the list just changes:
the row jumps to the bottom of its aisle, or appears from nowhere. Finished
aisles stay full height.

- **Today:**
  - `src/features/plans/shopApi.ts:112-119`: the realtime handler does not
    read the event. It drops it while any write of this device is pending
    (`pendingMutations.size > 0`) and otherwise invalidates the items query.
    A partner's change therefore reaches the screen as **a refetch**, never
    as an event payload.
  - `shopApi.ts:196-231`: a check-off is optimistic. `onMutate` calls
    `markPending(id)` before it writes the cache, so at the moment the cache
    changes for a local tap, `pendingMutations` holds that id. The refetch
    after the last settle then finds the row already in its new state.
  - `shopApi.ts:268`: quick-add is not optimistic. The new row (or the row it
    un-ticks, `mergeItemId`) arrives by refetch.
  - `src/features/plans/shop.ts:87`: `rowOrder` sorts unchecked before
    checked, then by `position`, so a checked row moves at once.
  - `src/features/plans/ShoppingPage.tsx:160` `ItemRow`; aisle cards render
    from `aisleGroups(...)` at `:756`, each with a plain `<p>` label.
    `StaplesSummary` (`:513`) is the existing collapsible pattern: a 48 px
    header button with `aria-expanded` and a rotating `ChevronDown`.
  - `plan_items.added_by` and `profiles.display_name` exist, and the
    `profiles_select` policy (`0036_profiles.sql:51`) lets a member read the
    rows of people they share a household with.
- **Files touched:**
  - `src/features/plans/listMotion.ts` (new, pure): what changed between two
    versions of the list, each row's old and new slot, an aisle's badge
    count, when an aisle becomes done, the saved aisle state.
  - `src/features/plans/listMotion.test.ts` (new).
  - `src/features/plans/useListMotion.ts` (new): the timers and DOM half —
    holds, the lift-and-drag animation, the saved aisle state.
  - `src/features/plans/shop.ts`: `ShopItem.added_by`; `aisleGroups` takes
    an optional "sort as" override so a held row keeps its old slot.
  - `src/features/plans/shopApi.ts`: `added_by` in the select; a
    `useMemberNames` query.
  - `src/features/plans/ShoppingPage.tsx`: aisle headers, badges, Minimize
    all, row effects.
  - `src/index.css`: the keyframes.
  - `e2e/list-motion.spec.ts` (new).

## Goal

- A check-off reads as one thing happening to one row: pop, tick,
  strike-through, a pause, then the row is carried to its new slot.
- A partner's change is visibly theirs.
- Aisles fold away, by hand, by themselves when done, or all at once, and a
  folded aisle says when something in it needs buying.

## Non-goals

- A `checked_by` column, or showing who checked an item off.
- Dragging rows by hand to reorder them.
- Sharing which aisles are minimized between the two phones.
- Animations for skip, delete or quick-add of your own items beyond what
  they do today.
- The Staples section: it keeps its own open/closed toggle.
- The page transitions (#142) and the loading screen (#143).

## Acceptance Criteria

Check-offs and live changes:

- [ ] Given an unchecked row, when you check it off, then the circle pops,
      the tick draws and the strike-through draws across the name, and after
      about 0.55 s the row lifts, is carried to its sorted slot, and is set
      down. Test: unit (hold and order), e2e (order before and after).
- [ ] Given your partner checks a row off, when the change arrives, then the
      same sequence plays with the olive wash and a hold of about 1.3 s; no
      initial or name is shown. Test: unit (`listChanges` + classification),
      component test with a refetch.
- [ ] Given a checked row would land in the slot it already occupies, then
      it is never lifted or moved. Test: unit (`slotMoves` is empty).
- [ ] Given a row is moving, then only rows whose sorted slot changes move;
      rows already below the landing slot stay still. Test: unit
      (`slotMoves`).
- [ ] Given rows are mid-animation, when you tap any other row, then it
      responds at once and animates on its own; no tap is ignored or queued.
      Test: e2e.
- [ ] Given a row is mid-animation, when you tap that same row again, then
      the new state wins: its earlier animation stops where it is and the
      row animates from its current position. Test: unit (the hold is
      dropped), e2e (final order).
- [ ] Given your partner adds an item to an open aisle, then the new row
      fades in at its sorted slot with the blush highlight and the adder's
      initial, and rows below glide down. Test: component test.
- [ ] Given that new row's final position is outside the visible part of
      the list (above the top, behind the nav pill, or on another store's
      tab), then "<display name> added <item name>" shows at the top for
      about 3 s; given it lands in view, then no message shows. Test: unit
      (`inView`), component test.
- [ ] Given a change this device made itself (a pending mutation for that
      id, a quick-add it sent, an item whose `added_by` is this user), then
      it is treated as yours: no olive wash, no initial, no message. Test:
      unit.

Minimizing aisles:

- [ ] Given an open aisle, when you tap its header, then its rows fold
      away, the chevron turns, and the header shows "N left" or "Done";
      tapping again unfolds it. The header is one button, at least 48 px
      tall, with `aria-expanded`. Test: component test, e2e.
- [ ] Given a minimized aisle, when an item in it is added or unchecked (by
      either person), then the aisle stays minimized and its badge counts
      every item now to buy in that aisle that was not to buy when it was
      minimized; no "added" message is shown for it. Test: unit
      (`badgeCount`), e2e.
- [ ] Given a counted item is checked off again, or deleted, while the aisle
      is minimized, then the badge count drops; at 0 the badge disappears.
      Test: unit.
- [ ] Given a minimized aisle with a badge, when you open it, then the badge
      clears and the rows show normally. Test: component test.
- [ ] Given you minimize aisles and reload the app or come back later the
      same week, then the same aisles are still minimized with the same
      badge counts. Test: unit (round trip through storage), e2e (reload).
- [ ] Given your partner's phone, then minimizing an aisle on yours changes
      nothing on theirs. Check: the state is only ever written to
      `localStorage`.
- [ ] Given a new week's list, then every aisle starts open. Test: unit (the
      state is keyed by plan id).
- [ ] Given an aisle with no items for the selected store, then it is not
      shown, as today.
- [ ] Given an open aisle, when its last item to buy is checked off (by
      either person), then once that row has settled and about 0.5 s has
      passed, the aisle minimizes by itself and shows "Done"; an aisle with
      a row still held or moving waits. Test: unit (`newlyDone`), component
      test with fake timers.
- [ ] Given a done aisle that you opened by hand, then it stays open; it
      minimizes by itself again only after it next gains an item to buy and
      that item is checked off. Test: unit (`newlyDone` fires on the change
      from some-left to none-left, not on the state).
- [ ] Given at least one aisle is open, then a "Minimize all" button (at
      least 48 px tall) shows above the list and minimizes every open aisle,
      each counting its badge from that moment. Test: component test.
- [ ] Given every aisle is minimized, then the same button reads "Open all"
      and opens every aisle, clearing all badges. Test: component test.

Both:

- [ ] Given reduced motion, then rows do not lift or travel and aisles do
      not fold: rows fade into the new slot and aisles open and close at
      once. The olive wash, the blush highlight and the badge still show.
      Check: CSS media query and the `motionEnabled()` branch; e2e with
      `reducedMotion`.
- [ ] Given screen readers and keyboard, then the DOM order of rows matches
      their visual order once a move completes (a real reorder, animated
      with transforms), a minimized aisle's rows are out of the tab order,
      and a badge reads as "N new items". Test: component test.
- [ ] The pure logic lives in `src/features/plans/listMotion.ts` with Vitest
      tests. `e2e/list-motion.spec.ts` covers a check-off reordering the
      list while another row is tapped mid-animation, and minimizing an
      aisle, adding an item to it, and seeing the badge.

## Edge Cases

- **null/empty:** no display name for the adder: the row still gets the
  blush highlight, no initial, and the message reads "Someone added …".
  `localStorage` unavailable: aisles work for the session and are not saved.
- **duplicates/idempotency:** a refetch that changes nothing produces no
  effects. The same aisle minimized twice keeps its first snapshot.
- **concurrency/race:** a partner's change that arrives while a tap of yours
  is still saving is shown after your write settles (the existing rule that
  protects optimistic values). A row re-tapped during its hold drops the
  hold and does not move. A done aisle that gains an item before its 0.5 s
  is up does not minimize.
- **permissions/visibility:** member names come through the existing
  `profiles_select` policy; nothing new is readable.
- **An item on another store's tab:** counts as out of view for the "added"
  message.
- **Skipped rows:** are not "to buy": they do not count in "N left" or the
  badge, as in the store tab's "9 of 20".
- **An item counted at minimize, checked, then unchecked while minimized:**
  not on the badge. It was to buy when the aisle was folded.

## Output / Deliverables

- **API / DB / UI changes:** no schema change. One more column in the
  `plan_items` select and one new read of `profiles`. The aisle label
  becomes a header button; the eyebrow row gains "Minimize all".
- **Test checklist:** `listMotion.test.ts`, `ShoppingPage` component tests,
  `e2e/list-motion.spec.ts`, the existing `e2e/shopping.spec.ts`.
- **Rollback notes:** revert. The `basketful:aisles:<plan id>` keys left in
  `localStorage` are inert.

## Implementation notes

- **Local or remote is decided when the cache changes**, by comparing the
  list before and after. A changed row is local if `pendingMutations` holds
  its id or this device marked it (quick-add merge, undo); an added row is
  local if `added_by` is this user. Everything else is the partner.
- **The hold.** A row whose checked state just changed keeps sorting as its
  old state until the hold ends (`aisleGroups`' `sortChecked` override).
  The checkbox, the strike-through and every count use the real state at
  once. When the hold ends the list re-sorts, React reorders the DOM, and
  the move is played with `Element.animate` from the old position (its
  layout offset plus any transform still running) to the new one.
- **Durations** (ms): hold 550 yours / 1300 partner's; lift 170, carry 460
  ease-in-out, set down 220; a row in the way steps aside in 200, timed to
  when the carried row is over it (`makeRoomDelay`), not for the whole carry:
  moving them all at once sent every one under the card together and left an
  empty slot behind it (owner's recording, 2026-11-16); olive wash 1300; blush 2600; initial 3000;
  message 3000; fold 460; auto-minimize 500 after the row settles.
- **No new dependency.** Web Animations for the carry, CSS keyframes and
  transitions for the rest, `grid-template-rows: 1fr → 0fr` for the fold.
- **Aisle state** is `{ [storeId|category]: string[] }` under
  `basketful:aisles:<plan id>`: the ids that were to buy when the aisle was
  minimized. Present means minimized; the badge is the ids to buy now that
  are not in it. Keying by plan is what resets it with the week.
- **Colours:** the blush highlight uses `--color-blush`, which has a dark
  value; the olive wash is `--color-olive` at 32%.
- The "added" message is a sonner toast at the top, 3 s.
- Aisle cards are #142 motion items (the stage flattens their
  `data-motion-group`); rows are not, so the two systems do not touch the
  same elements.

## Open questions

- None. Assumptions recorded above: an add on another store's tab counts as
  out of view; Staples is left alone; old weeks' aisle keys are not cleaned
  up (about 100 bytes a week).
