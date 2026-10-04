# #79 — Quick-add fails on a week with nothing planned yet

|                |                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------- |
| **Issue**      | [#79](https://github.com/Milkstraw/Grocery-List/issues/79)                                |
| **Spec**       | `PLAN.md` §4.5 (a plan is created on demand), §4.8 (quick-add)                            |
| **Migration**  | `0033` (claimed in `supabase/migrations/CLAIMS.md`)                                       |
| **Depends on** | #87 (merged): the migration ends by recording its number                                  |
| **Blocks**     | nothing; #71's spec adds `added_by` to this RPC if it lands second                        |
| **Status**     | In progress                                                                               |

## Context

- **Today:** a week's list hangs off its row in `plans` (`plan_items.plan_id
uuid not null`, `supabase/migrations/0003_plans.sql:45`). That row is only
  created on demand by `ensure_plan(household, week_start)`
  (`0012_plan_screen.sql:11`), which every Plan-tab action calls. The Shop tab
  reads the week's plan (`ShoppingPage.tsx:470`, `planId = plan.data?.id`), so
  for a week nobody has touched `planId` is `undefined`. It is passed on with a
  non-null assertion (`planId!`, `ShoppingPage.tsx:611`), and
  `useQuickAddItem` (`shopApi.ts:218`) inserts straight into `plan_items` with
  `plan_id: undefined`, which violates `not null`. The toast says "Could not
  add that item. Try again." every time.
- **Workaround today:** add any recipe or a day note to that week on the Plan
  tab first. That creates the plan row.
- **Files touched:**
  - `supabase/migrations/0033_quick_add_item.sql` — **new.** One RPC.
  - `supabase/tests/0033_quick_add_item.test.sql` — **new.** pgTAP.
  - `src/types/database.ts` — regenerated (`npm run db:types`).
  - `src/features/plans/shopApi.ts` — `useQuickAddItem(householdId, week)` calls
    the RPC and refreshes the week's plan and its items.
  - `src/features/plans/ShoppingPage.tsx` — `QuickAdd` takes the week, not
    `planId!`.
  - `src/features/plans/shopApi.test.tsx` (new), `ShoppingPage.test.tsx` —
    tests.
  - `e2e/quick-add-empty-week.spec.ts` — **new.** The phone flow.
  - `src/features/releases/notes.ts` — one `fixed` line.
  - `supabase/migrations/CLAIMS.md` — the `0033` row goes to `merged`.
- **Files read for reference:** `0012_plan_screen.sql` (the other plan RPCs run
  `security invoker` under the caller's RLS), `src/App.tsx` (the mutation
  cache reports every failed mutation).

## Goal

- Quick-add works on any week, with or without a plan, with the same result:
  the item lands on that week's list under the open store.
- The write is one transaction: the plan row and the item exist together or
  not at all.

## Non-goals

- Other Shop-tab actions on an empty week. There is nothing else to tap until
  an item exists.
- Auto-categorising quick-added items (#73).
- Push notifications for quick-adds (#71). Its spec writes `plan_items.added_by`
  on this path, so whichever lands second adds that column to this RPC.

## Acceptance Criteria

- [ ] Given a week with no plan row, when "milk" is quick-added on its Shop
      tab, then milk appears under Winco and the header reads "1 thing to buy".
- [ ] Given the same week, when the Plan tab is opened afterwards, then the
      week exists, its days are intact, and it has no recipes.
- [ ] Given a week that already has a plan, then quick-add behaves exactly as
      today (no second plan is created; `ensure_plan`'s `on conflict do
nothing` holds).
- [ ] Given two members quick-adding to the same empty week at the same
      moment, then both items land on **one** plan.
- [ ] Given a caller who is not a member of the household, when they call
      `quick_add_item`, then it fails under RLS and nothing is written.
- [ ] Given `anon`, then the function is not executable.
- [ ] Given the insert genuinely fails (offline, for example), then the toast
      still says "Could not add that item. Try again." and the error is
      reported with `reportError`, not swallowed.
- [ ] A pgTAP test covers the RPC (new week, existing week, non-member, anon).
      The Shop page test covers quick-add on an empty week.

## Edge Cases

- **null/empty:** a blank name is refused by the RPC (`22023`); the form
  already ignores one. A null store is allowed (the column is nullable; the
  list shows such an item under no store, as before).
- **duplicates/idempotency:** the plan is created once (`unique (household_id,
week_start)` plus `on conflict do nothing`); the item is a new row on every
  call, as today. Adding the same name twice gives two rows.
- **concurrency/race:** two first quick-adds to the same empty week: one
  `plans` insert wins, the other waits on the unique index, does nothing, and
  reads the winner's id. pgTAP cannot run two sessions, so the test calls the
  RPC as both members in turn; the single-plan guarantee itself is the unique
  constraint, which `ensure_plan` already relies on.
- **permissions/visibility:** `security invoker`, so `plans`' insert policy
  rejects a non-member (`42501`) even when the plan already exists, because the
  policy check runs before `on conflict`. A store that is not the household's
  is refused (`22023`): under the caller's RLS another household's stores read
  as missing, so the RPC cannot attach an item to them.
- **offline:** the mutation fails; the form clears (as today) and the toast
  appears; the mutation cache reports the error.

## Output / Deliverables

- **API / DB / UI changes:** `public.quick_add_item(p_household_id uuid,
p_week_start date, p_store_id uuid, p_name text) returns uuid` (the plan's
  id), `security invoker`, execute revoked from `public` and `anon`, granted to
  `authenticated`. The Shop tab calls it with the week instead of asserting a
  plan; on success it refreshes the week's plan (so `planId` appears) and the
  items.
- **Test checklist:**
  - `supabase/tests/0033_quick_add_item.test.sql`: new week (plan, seven days,
    item, no recipes), existing week (same plan id, one plan), two members, one
    plan, non-member, other household's store, blank name, `anon`.
  - `shopApi.test.tsx`: the hook calls the RPC with the week and store, and a
    failure is thrown, not swallowed.
  - `ShoppingPage.test.tsx`: quick-add on a week with no plan calls the mutation
    with the household and week.
  - `e2e/quick-add-empty-week.spec.ts` (iPhone 13): quick-add on an untouched
    week; header "1 thing to buy"; the Plan tab for that week has no recipes.
  - **Named manual check:** on the deploy preview (after `0033` is applied),
    quick-add "milk" on a week with nothing planned.
- **Rollback notes:** reverting the client change restores today's failure;
  dropping the function is harmless once nothing calls it. Plans created by
  quick-add are ordinary empty plans.

## Implementation notes

`ensure_plan` is reused, not copied, so a change to how a plan is created lands
here too. The item is inserted exactly as the client did: `is_manual`,
category `'Other'`, `position` left at its default.

The hook takes `(householdId, week)`, not `planId`. `invalidateQueries` on
`planKey(householdId, week)` is what brings `planId` into the page, which then
enables the items query; the items key for the returned plan id is invalidated
too, for the case where the plan already existed and its items are cached.

The error path needs no new code: a thrown RPC error rejects the mutation, the
form's `onError` shows the toast, and `App.tsx`'s mutation cache reports it
(`scope: 'mutation'`). The hook sets a `mutationKey` so the report says which
mutation it was.

## Open questions

- None. **Assumption recorded:** a store that is not the household's is refused
  in the RPC, which the old direct insert did not check. It cannot happen from
  the UI, and costs one `exists`.
