# FIX — Plan and Shop open on the week containing today

|                   |                                                     |
| ----------------- | --------------------------------------------------- |
| **Phase / tasks** | Fix — no task id; changes spec 4.5 behaviour        |
| **Spec**          | `PLAN.md` §4.5, §4.7, §12 (nav)                     |
| **Depends on**    | nothing                                             |
| **Blocks**        | nothing                                             |
| **Status**        | Done (`df1f451`, on `main` via #61)                                         |

## Context

- **Today:** `/plan` and `/shop` are redirect components that decide which
  week to open. `activeWeekStart`
  ([weeks.ts:58](../../src/features/plans/weeks.ts)) returns **next** week when
  this week's plan status is `'done'`. `activeListWeekStart`
  ([weeks.ts:79](../../src/features/plans/weeks.ts)) does the same, plus
  returns next week when this week has no list and next week does.

  To make those decisions, `PlanRedirect`
  ([PlanPage.tsx:107](../../src/features/plans/PlanPage.tsx)) issues a
  `usePlanStatus` query and `ShopRedirect`
  ([ShoppingPage.tsx:67](../../src/features/plans/ShoppingPage.tsx)) issues two
  `usePlanListState` queries, and both render a skeleton until they answer.
  Opening the app therefore waits on a round trip before it knows where to go.

- **Why it is changing:** the owner reported on 2026-09-21 that opening the
  app lands on the following week and asked for the current week instead.
  Both rules are deliberate and both are being dropped on that instruction.

- **What is lost, stated plainly:** a list built for next week while this week
  has none was the case `activeListWeekStart` existed for — without it the
  Shop tab opened this week's empty list "with no way through to the list just
  built". That way through now has to be the week chevrons, which are already
  on the screen. If that turns out to be too thin, the answer is a link on the
  empty state, not the old redirect.

- **Files touched:**
  - `src/features/plans/weeks.ts` — `activeWeekStart` loses its status
    argument; `activeListWeekStart` goes.
  - `src/features/plans/PlanPage.tsx`, `ShoppingPage.tsx` — the redirects stop
    querying and navigate straight away.
  - `src/features/plans/api.ts` — `usePlanStatus` and `usePlanListState` lose
    their only callers and go with them.
- **Files read for reference:** `src/lib/servings.ts` (`weekStart`).

## Goal

- `/plan` and `/shop` always open the week containing today.
- Opening the app makes no query just to decide where to go.

## Non-goals

- Changing how a week is computed. `weekStart` is correct and untouched.
- Changing what "done" means, or how a plan is finished.
- Removing the week chevrons or any other way of reaching another week.

## Acceptance Criteria

- [x] Given this week's plan is `done`, When `/plan` opens, Then it lands on
      the week containing today, not the following week.
- [x] Given this week has no list and next week does, When `/shop` opens, Then
      it lands on the week containing today.
- [x] Given any state at all, When either redirect renders, Then it navigates
      on the first render and issues no plan query of its own.
- [x] Given `week_start_dow` is 1 and today is Sunday, When `/plan` opens,
      Then it lands on the preceding Monday — the week containing today.
- [x] `usePlanStatus` and `usePlanListState` have no remaining callers and are
      deleted; nothing imports them.

## Edge Cases

- **null/empty:** no plan for this week is no longer a special case; the week
  opens empty, which is what a week with no plan looks like everywhere else.
- **duplicates/idempotency:** none; the redirect is a pure function of today
  and the setting.
- **concurrency/race:** the settings query still has to resolve before the
  start day is known. Until it does the redirect waits, as it does today.
- **permissions/visibility:** unchanged.

## Output / Deliverables

- **API / DB / UI changes:** no DB change. Two fewer queries on open.
- **Test checklist:**
  - `weeks.test.ts`: `activeWeekStart` returns the current week for every
    status, including `'done'`.
  - `PlanPage.test.tsx`: `/plan` with a done plan lands on this week.
  - `ShoppingPage.test.tsx`: `/shop` with a list only on next week lands on
    this week. This replaces the existing test asserting the opposite.
- **Rollback notes:** the deleted rules are in this file and in git; restoring
  them means restoring the two hooks with them.

## Implementation notes

Delete the rules rather than passing a flag through them. `activeWeekStart`
becomes `weekStart(today, dow)` and nothing else, which makes both redirects a
single `<Navigate>` once the settings query resolves.

`ShoppingPage.test.tsx` currently asserts the old behaviour in "the Shop tab
opens next week when that is where the list is". That test is the rule being
removed, so it is rewritten, not deleted — the new assertion is that the tab
stays on this week.

## Open questions

- None. The owner chose "always the current week" on 2026-09-21 over keeping
  the done rule.
