# FIX — A redirect cancels the exit, so Plan and Shop never swipe

|                   |                                                     |
| ----------------- | --------------------------------------------------- |
| **Phase / tasks** | Fix — no task id; follows P4-03 / P5-04             |
| **Spec**          | `PLAN.md` §12, `docs/design/motion.md`              |
| **Depends on**    | nothing                                             |
| **Blocks**        | nothing                                             |
| **Status**        | Done                                                |

## Context

- **Reported:** after the first sign-in the swipe fires on every tab change.
  From then on only Recipes and Settings swipe; moving to Plan or to the
  shopping list gives the entrance rise alone, with nothing travelling off
  frame.

- **Today:** two of the four tabs are not routes. `TAB_PATHS`
  (`src/app/motion.ts:9`) points the nav pill at `/plan` and `/shop`, and both
  are redirect-only: `PlanRedirect` (`src/features/plans/PlanPage.tsx:106`) and
  `ShopRedirect` (`src/features/plans/ShoppingPage.tsx:67`) take the household's
  start day from `usePlanDefaults`, work out the active week, and render
  `<Navigate replace>` to `/plan/:weekStart` and `/plan/:weekStart/shop`.
  Recipes and Settings redirect nowhere — which is exactly the split the report
  describes.

- **The mechanism:** `PageTransitions` treated every `REPLACE` as "commit now",
  setting `deadline.current = 0` and `setOutgoing(null)`. That cancels an exit
  **already in flight**, not just declines to start a new one. A tab tap runs:

  1. The location becomes `/plan`. `outgoing` is still null, so
     `<Routes location={displayed}>` renders `PlanRedirect` for one tick.
  2. Effects flush child-first, so that redirect's `<Navigate replace>` fires
     **before** the effect in `PageTransitions` sets `outgoing`. React batches
     the two updates.
  3. The `REPLACE` lands, takes the cancel branch, drops the held screen and
     clears the timer. No exit phase ever renders.

- **Why the first time works:** on the first visit the redirect's query is
  pending, so the route renders `PlanSkeleton` / `ShopSkeleton` instead of
  `<Navigate>`. The exit runs to completion and the `REPLACE` arrives a few
  hundred ms later, after the route has committed. Once TanStack has the week
  cached the redirect resolves inside that first render, in the same tick, and
  the exit is cancelled. Hence "works once, never again".

- **Shop takes it twice.** `ShoppingPage` (`ShoppingPage.tsx:489-493`) writes
  the selected store into the query string with
  `setSearchParams(..., { replace: true })` whenever `?store=` is absent — a
  second same-path `REPLACE` on the way in.

- **Scope of the damage:** the six of twelve tab hops that *land on* Plan or
  Shop, which includes both directions of Plan ↔ Shop. Leaving Plan or Shop
  for Recipes or Settings was never broken.

- **Files touched:** `src/app/PageTransition.tsx` — the `REPLACE` branch of the
  navigation effect. `src/app/PageTransition.test.tsx` — four tests.
- **Files read for reference:** `src/app/motion.ts`, `src/App.tsx`,
  `src/features/plans/PlanPage.tsx`, `src/features/plans/ShoppingPage.tsx`,
  `src/index.css` (the two keyframes), `e2e/motion.spec.ts`.

## Goal

- A tab whose route redirects swipes like any other tab, on every tap, warm
  cache or cold.
- The route commits to the redirect's destination, not to the redirect itself.

## Non-goals

- **Removing the redirects.** `/plan` and `/shop` have to stay: they are what a
  bookmark, the catch-all and `<Navigate to="/plan">` inside the plan screens
  resolve through, and the week they land on depends on data the pill cannot
  know.
- **Pointing the nav pill at `/plan/:weekStart` directly.** Same reason, and it
  would put a stale week in the pill the moment the plan rolls over.
- **Stopping the incoming route from mounting for one tick.** That mount is the
  mechanism this bug rode in on and it is wasteful in its own right — every tab
  tap mounts the destination, fires its queries and realtime subscriptions,
  tears them down and remounts the outgoing screen. Fixing it means computing
  `displayed` during render rather than in an effect, which is a rework of
  `PageTransitions` and belongs in its own task.

## Acceptance Criteria

- [x] Given the plan week is already in cache, When Plan is tapped from
      Recipes, Then the old screen is held in the `out` phase travelling left,
      and the route commits to `/plan/:weekStart` when the hold expires.
- [x] Given the same for Shop, When the shopping page then writes `?store=` for
      itself, Then that second redirect does not cut the hold short either.
- [x] Given a redirect that arrives after the hold has already expired (the
      cold-cache path, first sign-in), When it lands, Then nothing is held and
      the screen enters as it does today.
- [x] Given a screen is leaving, When the same tab is tapped a second time,
      Then the route still commits immediately — the P4-03 behaviour is
      unchanged, because that is a `PUSH`, not a `REPLACE`.
- [x] Given two tabs are tapped faster than a screen can leave, When the second
      lands, Then the hold is still the first one's — the P5-04 fix is
      unchanged.

## Edge Cases

- **null/empty:** no exit in flight (`deadline.current` is 0 or past) — the
  `REPLACE` commits straight away, as before.
- **duplicates/idempotency:** two redirects in a row (Shop: route redirect then
  store param) each re-arm the same deadline; neither extends it.
- **concurrency/race:** the outgoing screen keeps its **original** deadline, so
  a redirect cannot buy it more time. This is the P5-04 trap — a hold restarted
  from zero leaves the stage blank — and the fix re-arms with the remaining
  time, never a fresh full length.
- **permissions/visibility:** none. `previous.current` still advances to the
  redirected URL, so the next hop's direction is computed from
  `/plan/:weekStart`, not from `/plan`.

## Output / Deliverables

- **API / DB / UI changes:** none beyond the transition itself.
- **Test checklist:**
  - Four tests in `PageTransition.test.tsx` covering the criteria above. The
    first two fail before the change and pass after.
  - `npm run lint && npm run typecheck && npm test`.
  - `e2e/motion.spec.ts` still describes the right behaviour; it asserts the
    destination settles, which this does not alter.
- **Rollback notes:** one branch in one effect. Reverting restores the old
  cancel-on-`REPLACE` behaviour and the missing swipe with it.

## Implementation notes

Split the cancel condition in two. `REPLACE` gets its own branch **before** the
same-path / cook-mode one, because the store-param rewrite is a same-path
`REPLACE` and would otherwise be caught by the wrong rule:

```ts
if (navigationType === 'REPLACE') {
  const remaining = deadline.current - now;
  if (remaining <= 0) { deadline.current = 0; setOutgoing(null); return; }
  const timer = setTimeout(() => setOutgoing(null), remaining);
  return () => clearTimeout(timer);
}
```

The effect's cleanup clears the pending timer on every location change, so the
branch has to re-arm it — returning early without one is what would strand the
outgoing screen on stage forever.

The same-path cancel stays for `PUSH` and `POP` only. A same-path `PUSH` is a
second tap on the live tab and must commit; a same-path `REPLACE` is a filter
chip or the store tab, and if nothing is leaving the `setOutgoing(null)` it
used to run was a no-op anyway.

## Open questions

- The report also said moving **from** the week and list pages only rises. A
  repro shows Plan → Recipes and Plan → Settings holding and travelling
  correctly both before and after this change, so the fix does not address a
  "from" fault; the hops that were broken in both directions are Plan ↔ Shop,
  which land on a redirect. **Assumption recorded:** the two are the same
  report. If a flat Plan → Settings is still visible after this lands, it is a
  separate fault and wants its own look.
