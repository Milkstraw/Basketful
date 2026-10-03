# FIX — A redirect cancels the exit, so Plan and Shop never swipe

|                   |                                                     |
| ----------------- | --------------------------------------------------- |
| **Phase / tasks** | Fix — no task id; follows P4-03 / P5-04             |
| **Spec**          | `PLAN.md` §12, `docs/design/motion.md`              |
| **Depends on**    | nothing                                             |
| **Blocks**        | nothing                                             |
| **Status**        | Done (revised twice — see "Revision")               |

## Revision

The first version of this spec shipped with the fix in one commit and every
box ticked. A review against the code found:

- **The same-tab criterion was false for Plan and Shop, and the fix broke
  it.** It said a second tap on the live tab commits "because that is a
  `PUSH`". The nav pill links to `/plan` and `/shop`, never to the path on
  screen, so a re-tap on `/plan/:weekStart` is a `PUSH` to a _different_ path.
  It started an exit, and the redirect that followed — which used to cancel it
  — now kept it running: Plan slid off to the right and rose again as itself.
- **The late-redirect test tested nothing.** Its fixture redirected in the
  same tick; no `REPLACE` ever arrived after the hold. It passed on the old
  code too.
- **"Shop takes it twice" was wrong about timing.** `ShoppingPage` is not
  mounted while the old screen is held, so its `?store=` rewrite always lands
  after the commit. There is no second redirect mid-hold.
- **The e2e run only covers the cold path**, which always worked.

The criteria, edge cases and notes below are the corrected version, and the
follow-up commit adds the fix and tests for them. The e2e runs in
`e2e/motion.spec.ts` need the local stack and have not been run in CI yet.

### Second revision (#88, after the first CI e2e run)

The e2e runs above went into CI with #92 and failed in WebKit: a re-tap on
Plan or Shop still entered `out`. A harness in a real browser shows why. The
router applies a navigation inside `startTransition`, while the hold is set
from a passive effect at default priority, so React commits the hold first:
one frame of `out`, then the redirect's `REPLACE` commits it back to `in`,
which re-keys the stage and replays the entrance. Under `act()` jsdom flushes
both in one go, which is why the unit tests passed. The redirect route is not
mounted during the hold, so a fix inside `PageTransitions` cannot stop the
`REPLACE` from arriving one commit late.

**The fix moves to the source.** Once the household's week start is cached
(the `plan-defaults` query that `/plan` and `/shop` read), the nav pill links
Plan to `/plan/:weekStart` and Shop to `/plan/:weekStart/shop`, the same
answer the redirects give. A re-tap is then a same-path tap, which commits
with nothing moving, and a hop onto Plan or Shop from another tab is an
ordinary push that swipes. The bare `/plan` and `/shop` stay for a cold cache
and typed links, and the `REPLACE` branch above still covers them.

- **Unit:** `src/App.test.tsx`, with the week start cached the pill links
  Plan and Shop to this week. A unit test cannot show the extra frame.
- **e2e:** `e2e/motion.spec.ts`, a re-tap on Plan and on Shop never enters
  `out`, and the warm hop onto Plan still does.
- **Edge:** the link is worked out when the pill renders, and an app left
  open across a week boundary has not re-rendered it. The tap works the week
  out again, as the redirect did, and goes to this week when the two differ.

## Context

- **Reported:** after the first sign-in the swipe fires on every tab change.
  From then on only Recipes and Settings swipe; moving to Plan or to the
  shopping list gives the entrance rise alone, with nothing travelling off
  frame.

- **Today:** two of the four tabs are not routes. `TAB_PATHS`
  (`src/app/motion.ts:9`) points the nav pill (`src/app/AppShell.tsx`, a plain
  `<Link to>`) at `/plan` and `/shop`, and both are redirect-only:
  `PlanRedirect` (`src/features/plans/PlanPage.tsx:106`) and `ShopRedirect`
  (`src/features/plans/ShoppingPage.tsx:67`) take the household's start day
  from `usePlanDefaults`, work out the active week, and render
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
  `<Navigate>`. The exit runs to completion; the redirect route is not mounted
  during the hold (the held screen is), so it remounts after the commit and
  its `REPLACE` arrives later still. Once TanStack has the week cached the
  redirect resolves inside that one-tick mount, and the exit is cancelled.
  Hence "works once, never again".

- **A redirect only ever lands mid-hold from that one-tick mount.** Nothing
  the incoming route renders is mounted while the old screen is held, so a
  query that resolves during the hold cannot redirect until after the commit.
  In particular `ShoppingPage`'s `?store=` rewrite
  (`ShoppingPage.tsx:489-493`) always arrives with the hold already over.

- **The re-tap trap:** on `/plan/:weekStart`, tapping Plan pushes `/plan`, a
  different path, so the same-path rule does not see it. The redirect then
  replaces straight back to the path being held. Any rule that lets a
  `REPLACE` keep a hold running must commit when the `REPLACE` lands on the
  held screen's own path. The same goes for Shop: `/plan/:weekStart/shop` →
  `/shop` → `/plan/:weekStart/shop` (the `?store=` is dropped and rewritten
  from the remembered tab, as it always was).

- **Scope of the damage:** the six of twelve tab hops that _land on_ Plan or
  Shop, which includes both directions of Plan ↔ Shop. Leaving Plan or Shop
  for Recipes or Settings was never broken.

- **Files touched:** `src/app/PageTransition.tsx` — the navigation effect.
  `src/app/PageTransition.test.tsx` — the redirect tests.
  `e2e/motion.spec.ts` — warm-cache and re-tap runs.
  `docs/design/motion.md` — the redirect bullet.
- **Files read for reference:** `src/app/motion.ts`, `src/app/AppShell.tsx`,
  `src/App.tsx`, `src/features/plans/PlanPage.tsx`,
  `src/features/plans/ShoppingPage.tsx`, `src/index.css` (the two keyframes).

## Goal

- A tab whose route redirects swipes like any other tab, on every tap, warm
  cache or cold.
- The route commits to the redirect's destination, not to the redirect itself.
- A tap on the tab already on screen still lands without an exit, for Plan and
  Shop as for Recipes and Settings.

## Non-goals

- **Removing the redirects.** `/plan` and `/shop` have to stay: they are what a
  bookmark, the catch-all and `<Navigate to="/plan">` inside the plan screens
  resolve through, and the week they land on depends on data the pill cannot
  know.
- **Pointing the nav pill at `/plan/:weekStart` directly.** Same reason, and it
  would put a stale week in the pill the moment the plan rolls over.
- **Touching how `displayed` is computed.** The incoming route mounting for
  one tick is what this bug rode in on, and it is wasteful — but moving
  `displayed` into render is a rework of `PageTransitions` for its own task.
  Do not start it here.
- **A `REPLACE` sent by the screen that is leaving.** A held screen can still
  navigate — `ImportRecipePage.tsx:181` and `NewRecipePage.tsx:24` replace to
  the saved recipe when a save finishes. If that lands mid-hold it overrides
  the tab the reader tapped, as it did before this fix; the only change is that
  the hold now runs out instead of being cut short. Telling "the incoming
  route redirected" from "the outgoing screen navigated" needs the router to
  say who navigated, and is out of scope.
- **The "from Plan only rises" half of the report** (see Open questions).

## Acceptance Criteria

- [x] Given the plan week is already in cache, When Plan is tapped from
      Recipes, Then the old screen is held in the `out` phase travelling left,
      and the route commits to `/plan/:weekStart` when the hold expires.
- [x] Given the same for Shop, When Shop is tapped from Recipes, Then the
      `/shop` → `/plan/:weekStart/shop` redirect does not cut the hold short,
      and the shopping page's own `?store=` rewrite, which arrives after the
      commit, does not replay an exit.
- [x] Given a redirect that arrives after the hold has expired (the cold-cache
      path: the route shows its skeleton, then replaces), When it lands, Then
      nothing is held — the phase stays `in` throughout and the destination
      enters. The test fixture must redirect **after** the hold, not in the
      same tick.
- [x] Given Plan is on screen at `/plan/:weekStart`, When Plan is tapped
      again, Then no exit runs — the phase stays `in` and the heading never
      changes. The same for Shop on `/plan/:weekStart/shop`.
- [x] Given a screen is leaving, When a link to the exact path already on
      screen is tapped, Then the route commits immediately — the P4-03
      same-path rule for `PUSH` is unchanged.
- [x] Given two tabs are tapped faster than a screen can leave, When the second
      lands, Then the hold is still the first one's — the P5-04 fix is
      unchanged.
- [x] Given a redirect has landed, When the reader leaves that screen, Then
      the next hop's direction is computed from `/plan/:weekStart`, not
      `/plan`.

## Edge Cases

- **null/empty:** no exit in flight (`deadline.current` is 0 or past) — the
  `REPLACE` commits straight away, as before.
- **duplicates/idempotency:** a `REPLACE` that lands mid-hold re-arms the
  timer with the time left; a second one would do the same and still not
  extend it. (In the app today only the one-tick redirect lands mid-hold.)
- **concurrency/race:** the outgoing screen keeps its **original** deadline, so
  a redirect cannot buy it more time. This is the P5-04 trap — a hold restarted
  from zero leaves the stage blank — and the fix re-arms with the remaining
  time, never a fresh full length.
- **same screen:** a `REPLACE` whose path equals the held screen's path
  commits now. That is the re-tap on Plan or Shop. Re-tapping Plan while
  viewing a _different_ week (`/plan/next` → `/plan` → `/plan/this`) is a real
  move to another screen and swipes, leaving right as a pop to a shallower
  path does.
- **permissions/visibility:** none. `previous.current` still advances to the
  redirected URL.

## Output / Deliverables

- **API / DB / UI changes:** none beyond the transition itself.
- **Test checklist:**
  - `PageTransition.test.tsx`:
    - Plan and Shop from Recipes hold and then commit to the destination
      (fail on the pre-fix code).
    - A redirect that arrives after the hold, from a fixture that shows a
      placeholder and replaces on a timer longer than the hold, never enters
      `out`. It passes on the pre-fix code by design: it guards against a
      `REPLACE` that starts or restarts a hold.
    - Re-tapping Plan on `/plan/:weekStart` and Shop on
      `/plan/:weekStart/shop` never enters `out` (fail on the first version
      of this fix).
    - Leaving a redirected-to screen swipes in the right direction.
  - `e2e/motion.spec.ts`: with the week warm (Plan, then Recipes), a second
    tap on Plan enters the `out` phase; a re-tap on Plan while on Plan never
    does. Record whether `out` was seen with a `MutationObserver` installed
    before the click — the hold lasts about 350 ms, too short to poll for.
  - `npm run lint && npm run typecheck && npm test`.
- **Rollback notes:** one effect. Reverting restores the old
  cancel-on-`REPLACE` behaviour and the missing swipe with it.

## Implementation notes

- `REPLACE` gets its own branch **before** the same-path / cook-mode one.
  Otherwise the redirect is caught by the old rule and the exit is cancelled
  again.
- The branch commits when there is no time left **or** when the destination
  path is the held screen's path. Otherwise it re-arms the timer with
  `deadline.current - now`. The effect's cleanup clears the pending timer on
  every location change, so returning early without re-arming would leave the
  held screen on stage forever.
- The effect needs the held screen's path, which lives in `outgoing` state.
  Reading that state from the effect needs it in the dependency list, and
  then every hold re-runs the navigation logic. Keep the held location in a
  ref beside the state instead, and route every commit (the timer included)
  through one helper that clears the ref, the deadline and the state
  together, so they cannot drift.
- The same-path rule stays for `PUSH` and `POP` only. A same-path `REPLACE` is
  a filter chip or the store tab; with nothing leaving, committing was a no-op
  anyway.

## Open questions

- The report also said moving **from** the week and list pages only rises. A
  repro shows Plan → Recipes and Plan → Settings holding and travelling
  correctly both before and after this change; the hops broken in both
  directions are Plan ↔ Shop, which land on a redirect. **Assumption
  recorded:** the two are the same report. **Out of scope here** — if a flat
  Plan → Settings is still visible after this lands, it gets its own spec.
