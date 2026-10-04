# #79 — Quick-add fails on a week with nothing planned yet

|                |                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------- |
| **Issue**      | [#79](https://github.com/Milkstraw/Grocery-List/issues/79)                                |
| **Spec**       | `PLAN.md` §4.5 (a plan is created on demand), §4.8 (quick-add)                            |
| **Migration**  | `0033` (claimed in `supabase/migrations/CLAIMS.md`)                                       |
| **Depends on** | #87 (merged): the migration ends by recording its number                                  |
| **Blocks**     | nothing; #71's spec adds `added_by` to this RPC if it lands second                        |
| **Status**     | Built                                                                                     |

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
  - `src/features/plans/shopApi.ts` — `useQuickAddItem()` takes the household
    and week in its variables, calls the RPC, then refreshes the list as
    described under Implementation notes.
  - `src/app/queryClient.ts` — **new.** The app's `QueryClient` (with the
    reporting mutation and query caches) moved out of `App.tsx` so a test can
    build the real one.
  - `src/features/plans/ShoppingPage.tsx` — `QuickAdd` passes the household
    and week with each add, not `planId!`.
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

- [x] Given a week with no plan row, when "milk" is quick-added on its Shop
      tab, then milk appears under Winco and the header reads "1 thing to buy".
- [x] Given the same week, when the Plan tab is opened afterwards, then the
      week exists, its days are intact, and it has no recipes.
- [x] Given a week that already has a plan, then quick-add behaves exactly as
      today (no second plan is created; `ensure_plan`'s `on conflict do
nothing` holds).
- [x] Given two members quick-adding to the same empty week at the same
      moment, then both items land on **one** plan.
- [x] Given a caller who is not a member of the household, when they call
      `quick_add_item`, then it fails under RLS and nothing is written.
- [x] Given `anon`, then the function is not executable.
- [x] Given the insert genuinely fails (offline, for example), then the toast
      still says "Could not add that item. Try again." and the error is
      reported with `reportError`, not swallowed.
- [x] A pgTAP test covers the RPC (new week, existing week, non-member, anon).
      The Shop page test covers quick-add on an empty week.

## Edge Cases

- **null/empty:** a blank name is refused by the RPC (`22023`); the form
  already ignores one. A null store is allowed (the column is nullable; the
  list shows such an item under no store, as before).
- **duplicates/idempotency:** the plan is created once (`unique (household_id,
week_start)` plus `on conflict do nothing`); the item is a new row on every
  call, as today. Adding the same name twice gives two rows.
- **a second phone already on the empty week:** it holds "no plan" in its cache
  and has no live subscription (there is no plan to subscribe to), so it keeps
  showing an empty list until it refetches (refocus or navigation), or until it
  quick-adds itself, which loads the whole week's items. Known and accepted: a
  plan created from the Plan tab has always behaved the same way.
- **concurrency/race:** two first quick-adds to the same empty week: one
  `plans` insert wins, the other waits on the unique index, does nothing, and
  reads the winner's id. pgTAP cannot run two sessions, so its test calls the
  RPC as both members in turn. The race itself was checked by hand: two `psql`
  sessions, one per member, calling the RPC at the same moment on 40 fresh
  weeks; every week ended with one plan and both items.
- **permissions/visibility:** `security invoker`, so `plans`' insert policy
  rejects a non-member (`42501`) even when the plan already exists, because the
  policy check runs before `on conflict`. A store that is not the household's
  is refused (`22023`): under the caller's RLS another household's stores read
  as missing, so the RPC cannot attach an item to them.
- **offline:** the mutation fails; the form clears (as today) and the toast
  appears; the mutation cache reports the error.
- **the week changes while the write is in flight:** the field stays mounted
  across a week change whenever the new week's plan is already cached (React
  Router keeps the route's element; the page blanks to its skeleton only for a
  plan it has not loaded). The household and week therefore travel with each
  add, and the refresh goes to the week that was written to.
- **a toggle is in flight:** the list refresh is skipped; the last toggle to
  settle refetches, as it does for every other refresh, and picks the new item
  up. A fetch before then would put the checkmark back.
- **a fetch is already in flight:** it may predate the insert, so it is
  cancelled before the refresh, not joined.

## Output / Deliverables

- **API / DB / UI changes:** `public.quick_add_item(p_household_id uuid,
p_week_start date, p_store_id uuid, p_name text) returns uuid` (the plan's
  id), `security invoker`, execute revoked from `public` and `anon`, granted to
  `authenticated`. The Shop tab calls it with the week instead of asserting a
  plan; on success it refreshes the week's items and, if the page had no plan,
  the plan (so `planId` appears).
- **Deploy order:** quick-add on every week now calls `0033`, so the migration
  has to be applied **before** the merge deploys, or every quick-add fails until
  it is. It is additive (one function), so applying it early is safe: the live
  app does not call it. The PR description lists it as a before-merge step.
- **Test checklist:**
  - `supabase/tests/0033_quick_add_item.test.sql` (counts after the refused
    calls are scoped to the fixture household, so a real plan on those weeks in
    a shared database cannot fail it): new week (plan, seven days,
    item, no recipes), existing week (same plan id, one plan), two members, one
    plan, non-member, other household's store, blank name, `anon`.
  - `shopApi.test.tsx`: the hook calls the RPC with the household, week and
    store; the new plan arrives with its items cached; a failed first fetch
    caches an empty list; a week with a plan refreshes its items once and not
    its plan; a fetch in flight is cancelled, not joined; a pending toggle holds
    the refresh back; a week change mid-flight refreshes the original week;
    a failure is thrown and reported by the app's own client
    (`createQueryClient`), not swallowed.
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

The hook takes the household and week in each call's variables, not as
arguments and not as `planId`. What `onSuccess` does depends on whether the
page already held the week's plan:

- **It had one.** Its items query is mounted. Cancel any fetch in flight (an
  initial load has no data yet, so an invalidate alone would join it, and any
  fetch that began before the insert answers without the new item), then
  invalidate the items: one refetch. Skip both while `pendingMutations` is not
  empty, like the toggles' own refresh. The plan is not refetched.
- **It had none.** Fetch the returned plan's items first (again cancelling
  anything in flight), then invalidate the plan. In that order the plan reaches
  the page with its items already cached, so the page does not swap to its
  skeleton: that would unmount the quick-add field and drop the keyboard on the
  first item of an empty week. **If that fetch fails**, the simplest fix that
  keeps the page up is to cache an empty list and mark it stale: the page shows
  an empty list for a moment and its own query fills it in. Considered and
  rejected: caching a guessed item (it would need an id we do not have, and a
  tap on it would fail), and reworking `ShoppingPage` to keep the page mounted
  while its items load (a bigger change for a failure path).

A failed refresh never turns a saved item into an error.

The error path needs no new reporting code: a thrown RPC error rejects the
mutation, the form's `onError` shows the toast, and the app's mutation cache
reports it (`scope: 'mutation'`). The hook sets a `mutationKey` so the report
says which mutation it was. That cache lives in `src/app/queryClient.ts` so the
hook's test uses the real one: if it stopped reporting, the test fails.

## Open questions

- **Which dates may be a week start?** (Owner to decide; raised on #79.)
  `quick_add_item` accepts any date as `p_week_start`, and the Shop route only
  checks that its URL segment is a date, so `/plan/<a Tuesday>/shop` can create
  a plan on a date that is not a week start. Guarding it in the RPC means
  editing `0033`, which may already be applied for preview testing, and #72
  (migration `0030`) is changing how the week start is defined. Options: guard
  on the client now, a follow-up migration, or leave it to #72. Not changed
  here.
- **Assumption recorded:** a store that is not the household's is refused
  in the RPC, which the old direct insert did not check. It cannot happen from
  the UI, and costs one `exists`.
