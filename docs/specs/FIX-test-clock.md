# FIX — The suite reads the real clock and fails when the week turns

|                   |                                                  |
| ----------------- | ------------------------------------------------ |
| **Phase / tasks** | Fix — no task id; blocks all phase 5-8 chains    |
| **Spec**          | `PLAN.md` §10 (test plan)                        |
| **Depends on**    | nothing                                          |
| **Blocks**        | every open chain PR into `P5-P8`                 |
| **Status**        | Done (`6988a8f`)                                      |

## Context

- **Today:** `ShoppingPage.test.tsx:240` expects the Shop tab to route to
  `/plan/2026-09-20/shop` for "next week" and `:247` expects
  `/plan/2026-09-13/shop` for "this week". The comment above the first
  ([`:233`](../../src/features/plans/ShoppingPage.test.tsx)) says "the suite's
  fake clock" — there is no fake clock. `setSystemTime` appears nowhere in the
  repository and `vite.config.ts:14` configures vitest with no `setupFiles` at
  all. Every suite reads the real system date.

  The tests passed locally on 2026-09-19 (in the week of Sep 13) and failed in
  CI at 2026-09-20T03:05Z, when "this week" became the week of Sep 20:

  ```
  AssertionError: expected '/plan/2026-09-20/shop?store=winco'
                  to match /^\/plan\/2026-09-13\/shop/
  ```

  This is not a fault in any open PR. It reproduces on `P5-P8` itself, it will
  fail every chain's CI from now on, and it turns a red check into noise that
  has to be re-diagnosed per PR.

  Fourteen suites hardcode a September 2026 date; `2026-09-13` alone appears 83
  times. They are correct as written and stay as written — what is missing is
  the clock they assume.

- **Files touched:**
  - `src/test/setup.ts` — **new.** Pins `Date` for the whole suite.
  - `vite.config.ts` — `test.setupFiles` points at it.
- **Files read for reference:** `src/features/plans/weeks.ts` (what "this
  week" means), `src/features/plans/ShoppingPage.test.tsx` (the failure).

## Goal

- The suite gives the same result on any calendar day, on any machine, in any
  timezone.
- A red CI check means the pull request is broken.

## Non-goals

- Rewriting the fourteen date-carrying suites to compute dates relative to
  now. The hardcoded dates are readable and are what the comments describe;
  the bug is the missing clock, not the literals.
- Faking `setTimeout`, `setInterval` or `requestAnimationFrame`. Only `Date`
  is pinned, so animation, debounce and realtime tests keep real timers.
- Touching any open chain branch. This lands on `P5-P8`; chains pick it up
  with `git merge P5-P8`.

## Acceptance Criteria

- [x] Given the suite runs on any date, When `npm test` runs, Then the same
      tests pass (772 when written; the suite has grown since) — including
      `ShoppingPage.test.tsx` "the Shop tab opens next week when that is where
      the list is" (rewritten since by `FIX-open-on-current-week.md`).
- [x] Given a test reads `new Date()` or `Date.now()`, When it runs, Then the
      date is 2026-09-15 (a Tuesday, inside the week of Sep 13 that the
      suites assume).
- [x] Given a test uses `setTimeout`, a CSS transition, or a realtime
      subscription, When it runs, Then its timers behave as they do today.
- [x] Given CI runs the suite at any UTC hour, When the local day and the UTC
      day differ, Then the result does not change.

## Edge Cases

- **null/empty:** none — the clock is set before any test file loads.
- **duplicates/idempotency:** a suite that installs its own fake timers still
  wins locally; the global setup must not fight `vi.useFakeTimers()` inside a
  test.
- **concurrency/race:** vitest runs files in parallel workers; the setup file
  runs once per worker, so every worker gets the same pinned date.
- **permissions/visibility:** none.

## Output / Deliverables

- **API / DB / UI changes:** none. Test configuration only.
- **Test checklist:**
  - `npm test` passes in full.
  - `ShoppingPage.test.tsx:240` passes on a machine whose real date is outside
    the week of Sep 13 — verify by running the suite with the system clock
    untouched but confirming the assertion no longer depends on it.
  - No suite that relies on real timers regresses; if one does, it is named
    here and fixed rather than exempted.
- **Rollback notes:** delete `src/test/setup.ts` and the `setupFiles` line.
  Nothing else depends on it.

## Implementation notes

Use `vi.useFakeTimers({ toFake: ['Date'] })` rather than a bare
`vi.useFakeTimers()`. The bare form fakes every timer and would hang or change
behaviour in the animation and realtime suites; `toFake` narrows it to `Date`,
which is the only thing at fault.

Pin to `2026-09-15T12:00:00Z` — midday Tuesday, inside the week of Sep 13.
Midday avoids a date that flips across timezones; a Tuesday avoids sitting on
a week boundary where an off-by-one in `weeks.ts` would pass by luck.

## Open questions

- **Does any suite depend on the real date or on real elapsed time?** Assume
  not: `toFake: ['Date']` leaves timers alone, and the fourteen date-carrying
  suites all assume the week of Sep 13 already. The full run proves it — if a
  suite fails, it is named in the test checklist above and fixed, never
  exempted.
