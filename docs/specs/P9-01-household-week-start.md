# P9-01 — One week start for the household

|                   |                                                                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| **Phase / tasks** | P9 — P9-01                                                                                         |
| **Spec**          | `PLAN.md` §3 (`user_settings`, `households`), §4.5                                                 |
| **Migration**     | 0030                                                                                               |
| **Depends on**    | [`FIX-week-start-dow-shifts-plans.md`](FIX-week-start-dow-shifts-plans.md) (migration 0029, merged) |
| **Blocks**        | nothing                                                                                            |
| **Status**        | Not started                                                                                        |

## Context

- **Today:** `week_start_dow` is a **per-user** column on `user_settings`
  (`supabase/migrations/0001_foundations.sql:37`), while a plan is a
  **per-household** row keyed by `plans.week_start`
  (`supabase/migrations/0003_plans.sql:7`). The two do not agree, and nothing
  reconciles them.

  Two people in one household can therefore hold different start days against
  one shared plan. Each app computes a different `week_start` from its own
  setting, so the same plan is "this week" to one of them and missing to the
  other — `usePlanDefaults`
  ([detailApi.ts:118](../../src/features/recipes/detailApi.ts)) reads the
  caller's own row and nothing else.

  Migration 0029 made this sharper rather than softer: `set_week_start_dow`
  now slides the household's plans onto the new grid, so whoever changes their
  own setting moves the **shared** plans under the other person. The plans end
  up on a grid the second member's app does not compute, and their weeks read
  empty — the exact bug 0029 set out to fix, arriving from the other side.

- **The shape already exists.** `households.default_servings` is a shared
  planning default, read by the same query
  ([detailApi.ts:117](../../src/features/recipes/detailApi.ts)). The week start
  belongs beside it. It is the odd one out, not a precedent.

- **What stays per user:** `unit_system` and `edit_scope`. Cups against grams
  is a reader's preference and two people can hold different ones without the
  data disagreeing. A calendar cannot.

- **Files touched:**
  - `supabase/migrations/0030_household_week_start.sql` — **new.** Adds the
    column, backfills it, repoints `set_week_start_dow`, drops the old column.
  - `supabase/tests/0030_household_week_start.test.sql` — **new.**
  - `src/features/recipes/detailApi.ts` — `usePlanDefaults` reads the
    household's value.
  - `src/features/settings/WeekStartSection.tsx` — copy says it is shared.
  - `src/types/database.ts` — regenerated.
- **Files read for reference:** `supabase/migrations/0029_week_start_dow.sql`,
  `src/features/plans/weeks.ts`, `src/lib/servings.ts`.

## Goal

- One week start per household. Both members compute the same grid from the
  same value, so a plan is the same week to both of them.
- Changing it still moves the plans, exactly as 0029 does now.
- The second member's app picks the change up without reinstalling or signing
  out.

## Non-goals

- Moving `unit_system` or `edit_scope`. They are per person and stay there.
- A permission model for who may change it. Any member may, as with every
  other household setting today.
- Per-user display of a different week. Two grids over one plan is the bug.
- Realtime push of the change. Settled below as a refetch, not a subscription.

## Acceptance Criteria

- [ ] Given a household whose members held different start days, When
      migration 0030 runs, Then `households.week_start_dow` holds the value of
      the **earliest-joined member** and both members read that one value.
- [ ] Given any household, When 0030 runs, Then no plan moves. The migration
      changes where the setting is read from, not what it is.
- [ ] Given member A changes the start day, When member B's app next refetches
      the plan defaults, Then B sees the same grid and the same plans as A.
- [ ] Given member A changes the start day, When the call completes, Then the
      household's plans have slid onto the new grid exactly as 0029 specifies,
      keeping day offsets, order and night-off notes.
- [ ] Given a caller who is a member of no household, When they call
      `set_week_start_dow`, Then it raises `42501` and nothing changes.
- [ ] Given `anon`, When the function is called, Then it is not executable.
- [ ] Given `p_dow` outside 0–6, When called, Then it raises `22023` and
      neither the setting nor any plan changes.
- [ ] Given the migration has run, When anything queries
      `user_settings.week_start_dow`, Then the column is gone and no code
      references it.
- [ ] `supabase test db` passes, including every existing file.

## Edge Cases

- **null/empty:** a household whose members have no `user_settings` row at all
  backfills to 0 (Sunday), the current default.
- **duplicates/idempotency:** two members holding the same value backfill to it
  without ambiguity. The earliest-joined rule only bites when they differ.
- **concurrency/race:** both members changing the day at once is two calls
  against one row; the second wins, and its plan shift runs against the
  first's result. The `<> 0` guard carried over from 0029 makes the loser a
  no-op rather than a double shift.
- **permissions/visibility:** the function is `security definer` and must
  check membership explicitly. It can no longer lean on "the caller's own row"
  for its authorisation, which is the one real security difference from 0029.

## Output / Deliverables

- **API / DB / UI changes:**
  - `households.week_start_dow smallint not null default 0 check (week_start_dow between 0 and 6)`.
  - `set_week_start_dow(p_dow smallint)` keeps its name, signature and return
    value (the number of plans moved), so the client call site does not
    change. It writes the household row instead of `user_settings`.
  - `user_settings.week_start_dow` dropped in the same migration, after the
    backfill.
  - The settings section says the setting is shared, so changing it is not a
    surprise to the other person.
- **Test checklist:** `supabase/tests/0030_household_week_start.test.sql` —
  the nine criteria above, pgTAP, including a non-member refused with `42501`
  and a backfill where the two members disagree.
- **Rollback notes:** the drop is the irreversible half. Re-adding the column
  restores the schema but not the per-user values, which is acceptable — they
  were one small integer each, and after this the household value is the one
  that matters. Snapshot the hosted project before running it.

## Implementation notes

**Backfill rule, stated once so it is not re-derived:** the household takes the
`week_start_dow` of its earliest-joined member (`household_members.created_at`,
ties broken by `user_id`). That is the person who created the household and
whose plans are already on that grid, so it is the value that leaves the most
plans where they are. Any other rule — most recent write, the non-default one,
the owner's — is defensible, but the migration must pick one and say so in a
comment: on a two-person household the wrong pick silently reshapes somebody's
calendar.

**Do not move plans in 0030.** The backfilled value is the grid the plans are
already on for at least one member, and 0029's shift is the right tool only
when somebody deliberately changes the day. A migration that reshapes plans on
deploy is a migration nobody can review honestly.

`set_week_start_dow` must resolve the household from `household_members` and
raise `42501` when the caller has none, rather than returning 0 as it does
today. Under 0029, "no household" meant "nothing shared to move"; here it means
"you are asking to change something that is not yours".

**The settings screen keeps `usePlanDefaults`** — it already fetches the
household row, so moving the column removes a `user_settings` read rather than
adding a query. `unit_system` still comes from `user_settings`, so that half of
the `Promise.all` stays.

## Open questions

- **How does the other member find out?** `usePlanDefaults` has
  `staleTime: 5 * 60_000`, so B's app picks the change up within five minutes,
  or immediately on a refetch. **Assumption recorded:** that is enough. A
  realtime subscription on the household row is the alternative and is not
  worth a channel for a value that changes about once. If B is mid-shop when it
  changes, they see it on the next focus, which is how every other shared
  change in the app already behaves.
- **Should the old per-user column be kept for a release?** **Assumption
  recorded:** no. Two sources of truth for one calendar is the defect being
  fixed, and leaving the column invites a future read of it. It is dropped in
  the same migration, after the backfill, in one transaction.
