# FIX — Changing the week start day leaves the plans behind

|                   |                                                    |
| ----------------- | -------------------------------------------------- |
| **Phase / tasks** | Fix — no task id                                   |
| **Spec**          | `PLAN.md` §3 (`user_settings`), §4.5               |
| **Migration**     | 0029                                               |
| **Depends on**    | nothing                                            |
| **Blocks**        | nothing                                            |
| **Status**        | Done (`9926d60`, `0029_week_start_dow.sql`, on `main` via #61)                                        |

## Context

- **Today:** a plan is keyed by `plans.week_start` (a date) and each recipe
  sits at `plan_recipes.day`, an offset of 0–6 from it
  (`supabase/migrations/0003_plans.sql:7,33`). A recipe's real calendar date is
  `week_start + day`.

  `week_start_dow` lives on `user_settings`
  (`supabase/migrations/0001_foundations.sql:37`) and every screen computes the
  week with it. Change it and the app computes a different `week_start`,
  queries `.eq('week_start', …)`, finds no row, and shows an empty week. The
  plan is still there, keyed to the old grid, unreachable from any screen that
  derives its date from the new setting.

  `WeekStartSection` (`src/features/settings/WeekStartSection.tsx:22`) writes
  the setting with a bare `upsert` and touches nothing else.

- **Reported:** 2026-09-21, "when I change the start date of the week, it
  gives me an empty week plan. The recipes should be connected to the date so
  that if I change the start day, the recipes are adjusted to match."

- **Files touched:**
  - `supabase/migrations/0029_week_start_dow.sql` — **new.** One RPC.
  - `supabase/tests/0029_week_start_dow.test.sql` — **new.**
  - `src/features/settings/WeekStartSection.tsx` — calls the RPC.
  - `src/types/database.ts` — regenerated.

## Goal

- Changing the week start day leaves no plan stranded: every plan moves onto
  the new grid, keeping its shape.
- The setting and the move happen together or not at all.

## Non-goals

- **Keeping each recipe on its calendar date.** That was the alternative, and
  it was not chosen. It would split one old week across two new ones, merge
  into existing plans, and renumber days; this slides the week intact instead,
  so Tuesday's dinner may become Monday's. Recorded because the difference is
  the whole decision.
- Making `week_start_dow` a household setting. It is per user today, and that
  is a bigger change than this fix (see Open questions).
- Touching generated shopping lists. `plan_items` hang off `plan_id`, not off
  a date, so they follow their plan without being rewritten.

## Acceptance Criteria

- [x] Given a household with a plan on a Sunday grid, When a member changes
      the start day to Monday, Then that plan's `week_start` moves to the
      Monday of the week containing its old start, and every
      `plan_recipes.day` and `plan_days.day` is unchanged.
- [x] Given the change moved the plan, When the plan screen opens, Then it
      shows those recipes rather than an empty week.
- [x] Given several plans, When the start day changes, Then all of them move
      by the same number of days and none collides with another.
- [x] Given a target week that already has a plan, When the change runs, Then
      that one plan is left where it is and the others still move.
- [x] Given the caller is in no household, When the change runs, Then the
      setting is still saved and nothing else happens.
- [x] Given `p_dow` outside 0–6, When the change runs, Then it raises `22023`
      and the setting is unchanged.
- [x] Given `anon`, When the function is called, Then it is not executable.
- [x] Given the same day it is already set to, When chosen, Then nothing moves.

## Edge Cases

- **null/empty:** no plans at all is a no-op that still saves the setting.
- **duplicates/idempotency:** running it twice with the same day moves nothing
  the second time — the shift for a plan already on the grid is zero.
- **concurrency/race:** the setting write and the plan moves are one
  statement-pair inside one function, so a reader sees both or neither.
- **permissions/visibility:** `security definer` with `search_path = ''`,
  revoked from `public` and `anon`, granted to `authenticated`, and scoped to
  the caller's own household — it can move nobody else's plans.

## Output / Deliverables

- **API / DB / UI changes:** new `set_week_start_dow(smallint)` RPC returning
  the number of plans moved. The settings screen calls it instead of upserting
  and invalidates the plan queries as well as the defaults.
- **Test checklist:** `supabase/tests/0029_week_start_dow.test.sql` — the
  eight criteria above, pgTAP.
- **Rollback notes:** dropping the function restores the old behaviour; plans
  already moved stay moved, and changing the day back moves them back.

## Implementation notes

The shift for one plan is `(dow(week_start) - p_dow + 7) % 7` days
**backwards**: the plan lands on the new-grid week that contains its old start
date. Because every plan written under one setting shares a day of week, they
all shift by the same amount, which is why nothing collides in the normal case
and why a `not exists` guard is enough for the abnormal one (plans left on a
third grid by an earlier change).

Do not use a deferrable constraint or a two-pass update. Shifting backwards by
1–6 days can never land on another plan's current `week_start`, since those
are seven days apart on the old day of week.

## Open questions

- **`week_start_dow` is per user; plans are per household.** Two people in one
  household can hold different start days, and this function moves the shared
  plans for whoever changed theirs last. That is the existing model's problem,
  not this fix's, and for a two-person household it is visible: the other
  person's app will compute a grid the plans no longer sit on. **Assumption
  recorded:** acceptable for now, flagged to the owner on 2026-09-21. The real
  answer is to move the setting to the household, which is its own task.
