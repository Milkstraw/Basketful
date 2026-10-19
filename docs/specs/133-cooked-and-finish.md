# #133 — Finish shopping on the list, "Everything's cooked" on the plan

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#133](https://github.com/Milkstraw/Grocery-List/issues/133) |
| **Spec**       | `PLAN.md` §4.5, §4.8                   |
| **Migration**  | `0040` — claimed in `supabase/migrations/CLAIMS.md` |
| **Depends on** | #130 (`0039`); built on its branch and ships with it in 1.7.0 |
| **Blocks**     | nothing                                |
| **Status**     | Done                                   |

## Context

"Finish shopping" does two unrelated jobs in one tap. It closes the shopping
trip and also counts every recipe on the week as cooked. Shopping ends at the
start of the week and cooking at the end, so the cooked stats are wrong for
any meal that was never made. Nothing handles meals that didn't get cooked.

- **Today:**
  - `src/features/plans/PlanPage.tsx:687-691`: the "Finish shopping" button
    on the plan page, shown when `generated_at` is set and `status !== 'done'`.
  - `src/features/plans/PlanPage.tsx:793-811`: the "Finish shopping?" dialog,
    "Just finish" / "Move to next week". `finish()` at `:550-560`.
  - `src/features/plans/api.ts:143-160`: `useFinishPlan` calls RPC
    `finish_plan(p_plan_id, p_roll_over)`.
  - `supabase/migrations/0016_finish_plan.sql`: `finish_plan` sets
    `status = 'done'`, adds 1 to `cooked_count` and sets `last_cooked_at` on
    every recipe in the plan, and optionally rolls unchecked, unskipped items
    into next week as manual items at the same store. It is idempotent because
    the status change is the guard.
  - `src/features/plans/PlanPage.tsx:236-260`: "How was it?" thumbs on cards
    for days that have passed. They set `recipes.rating` (`'up' | 'down' |
    null`), which is **household-level on the recipe, not per week**.
    Unscheduled cards never show thumbs.
  - `src/features/plans/ShoppingPage.tsx`: the list page. It already loads
    the plan with `usePlan` (`:568`), so it has `id`, `status` and
    `generated_at`. It has no finish control.
  - `src/features/plans/listApi.ts:21-58`: `generateList` loads
    `plan_recipes` and turns them into lines with the pure `planLines`
    (`src/features/plans/plan.ts:182`). `mergeIngredients` merges the lines
    and `generate_plan_items` writes them.
  - `ensure_plan(household_id, week_start)` (`0012_plan_screen.sql:8`)
    creates a week on demand.
- **Files touched:**
  - `supabase/migrations/0040_finish_and_cooked.sql`: new columns, a
    redefined `finish_plan`, and a new `finish_cooking`.
  - `src/types/database.ts`: regenerated.
  - `src/features/plans/plan.ts`: `Plan` gains `cooked_at`, `PlanRecipe`
    gains `ingredients_bought`, and `planLines` skips bought cards.
  - `src/features/plans/api.ts`: the plan select gains the two columns, and a
    new `useFinishCooking` is added.
  - `src/features/plans/FinishShoppingDialog.tsx` (new): the existing
    dialog, moved out of `PlanPage.tsx` unchanged apart from its copy.
  - `src/features/plans/CookedSheet.tsx` (new): the "Everything's cooked"
    sheet.
  - `src/features/plans/PlanPage.tsx`: the finish button and dialog are
    removed, and the cooked button and sheet are added.
  - `src/features/plans/ShoppingPage.tsx`: the Finish shopping button and
    dialog are added.
  - `src/features/plans/listApi.ts`: the `plan_recipes` select gains
    `ingredients_bought`.
  - `src/features/releases/notes.ts`, `package.json`, `package-lock.json`:
    a line in #130's 1.7.0 entry, with no extra bump.
  - `PLAN.md` §4.5 (last bullet) and §4.8 ("Finish shopping"): rewritten to
    match this behaviour.
- **Files read for reference:** `0016_finish_plan.sql`, `0012_plan_screen.sql`
  (`ensure_plan`, `copy_last_week`), `0022_plan_rearrange.sql` (Unscheduled
  positions), `src/features/plans/RearrangeSheet.tsx` (sheet pattern).

## Goal

- Finishing shopping and finishing cooking become two separate actions, each
  on the screen where it happens.
- Meals that weren't cooked carry over to next week without buying their
  ingredients twice.
- Cooked stats count only meals that stayed on the week.

## Non-goals

- Per-week ratings. The thumbs stay on the recipe.
- Changing what "Move to next week" does for list **items**.
- Picking a night for a carried-over recipe. It lands in Unscheduled, and
  Rearrange does the rest.
- Changing the quick-add "active plan" rule. It still keys off
  `status = 'done'`, which only Finish shopping sets.
- Editing `ingredients_bought` after the move. A carried-over card shows that
  its ingredients were already bought, and removing and re-adding the card
  resets it.
- Carrying `ingredients_bought` or `cooked_at` through Export / Import, or
  through Copy last week. Both columns default on the way in (see Edge
  Cases).
- Regenerating **this** week's list when cards leave it. The list is a
  snapshot of what was bought.

## Acceptance Criteria

**Finish shopping, on the list page**
- [ ] Given a week with a generated list and `status !== 'done'`, when I open
      its shopping list, then a full-width "Finish shopping" button
      (CalendarCheck icon, 48 px or taller) sits below the list, and the plan
      page no longer has one.
- [ ] Given I tap it, then today's dialog opens with "Just finish" and "Move
      to next week". Its copy no longer mentions recipes counting as cooked.
- [ ] Given I choose either option, then the plan is marked `done` and no
      recipe's `cooked_count` or `last_cooked_at` changes.
- [ ] Given I choose "Move to next week", then unchecked, unskipped items land
      on next week's list as manual items at the same store, exactly as they
      do today.
- [ ] Given a week already marked done, when I open its list, then the button
      is gone, and a second `finish_plan` call changes nothing.

**Everything's cooked, on the plan page**
- [ ] Given a week with at least one recipe and `cooked_at` null, when I open
      the plan, then an "Everything's cooked" button (CookingPot icon) is in
      the header row where "Finish shopping" was. It doesn't depend on the
      list or on Finish shopping.
- [ ] Given I tap it, then a sheet lists every recipe card on the week, in
      plan order, each with a "Move to next week" checkbox. Cards whose recipe
      has no rating are ticked, and rated ones are not.
- [ ] Given a card is ticked, then it also shows an "Add its ingredients to
      the list again" checkbox, off by default. Unticking the card hides it.
- [ ] Given I confirm, then in one RPC:
      - every ticked card leaves this week and lands at the end of next week's
        Unscheduled, with the same recipe, version and servings, and
        `ingredients_bought` set to the inverse of that checkbox;
      - next week's plan is created if missing;
      - every recipe that still has a card on this week gets
        `cooked_count + 1` and `last_cooked_at = now()`, once per recipe;
      - this week's `cooked_at` is set.
- [ ] Given nothing is ticked, when I confirm, then only the cooked stats and
      `cooked_at` are written.
- [ ] Given a carried-over card with the checkbox **on**, when next week's list
      is generated, then its ingredients are on it.
- [ ] Given a carried-over card with the checkbox **off**, when next week's list
      is generated, then none of its ingredients come from it. Its card on
      next week's plan reads "Ingredients already bought".
- [ ] Given next week already has a generated list, when cards move into it,
      then that list regenerates (`regenerateIfGenerated`), the same as any
      other add.
- [ ] Given `cooked_at` is set, then the button is gone and the header reads
      "Everything's cooked." A second `finish_cooking` call moves nothing and
      counts nothing.
- [ ] A toast confirms: "Moved n to next week" or "Week is cooked".
- [ ] Every new control is at least 48 px. Icons are Lucide, with no emoji.

**Housekeeping**
- [ ] `PLAN.md` §4.5 and §4.8 describe the new behaviour.
- [ ] The changes are listed under `new` in the 1.7.0 entry that #130 opened. No separate bump: the owner wants both in 1.7.0.

## Edge Cases

- **null/empty:** A week with no recipes shows no cooked button. A recipe
  card with no matching version is still listed and still movable.
- **duplicates/idempotency:** `finish_cooking` guards on
  `cooked_at is null`, the same pattern as `finish_plan`'s status guard, so a
  double tap or a retry after a lost response is a no-op that returns null.
  A recipe on the week twice, with one card moved and one kept, counts as
  cooked once. Next week can end up with two cards for the same recipe, which
  Unscheduled allows.
- **weeks finished before #133:** their cooks were already counted by the old
  `finish_plan`, so the migration sets `cooked_at = updated_at` on every
  `done` plan. "Everything's cooked" never shows on them.
- **a card listed twice with different answers:** "add again" wins, so food is
  never wrongly left off the list.
- **Remove, then Undo:** the restored card keeps `ingredients_bought`.
- **a list with nothing on it** (every card bought): Finish shopping still
  shows, so the week can still be finished.
- **concurrency/race:** Both phones tapping at once: the guarded `update`
  lets only one call through. Cards are locked with `for update` before they
  move, as `move_plan_recipe` does.
- **permissions/visibility:** `security invoker`, so RLS on `plans` and
  `plan_recipes` decides access. Any `plan_recipe_id` in the payload that
  isn't on `p_plan_id` raises `P0002` and nothing is written. Execute is
  granted to `authenticated` only.
- **Export / Import:** `import_household` lists `plan_recipes` columns
  explicitly, so a restored card gets `ingredients_bought = false` (its
  ingredients come back on a regenerated list) and a restored plan gets
  `cooked_at = null` (the button shows again on old weeks). Both are harmless
  and noted as non-goals.
- **Copy last week:** copies cards without the flag, so their ingredients are
  listed. That's correct, because it's a new week of shopping.

## Output / Deliverables

- **DB (`0040_finish_and_cooked.sql`):**
  - `alter table public.plans add column cooked_at timestamptz;`
  - `alter table public.plan_recipes add column ingredients_bought boolean not null default false;`
  - `create or replace function public.finish_plan(uuid, boolean)`: the same
    body as 0016 without the `recipes` update.
  - `create function public.finish_cooking(p_plan_id uuid, p_moves jsonb) returns uuid`,
    where `p_moves` is `[{ "plan_recipe_id": uuid, "add_ingredients": bool }]`.
    It returns next week's plan id when anything moved, otherwise null.
  - Ends with `select public.record_schema_version(40);`.
- **API:** `useFinishCooking()` in `api.ts`. It returns next week's plan id.
  On success it calls `regenerateIfGenerated(nextId)` when the id isn't null,
  then invalidates plans with `refetchType: 'all'`.
- **UI:** `FinishShoppingDialog` (moved), `CookedSheet` (new), and button
  changes on `PlanPage` and `ShoppingPage`.
- **Test checklist:**
  - pgTAP `supabase/tests/0040_finish_and_cooked.test.sql`: `finish_plan`
    leaves the cooked stats alone; `finish_cooking` moves cards with version,
    servings and flag intact, counts kept recipes once, is a no-op the second
    time, rejects a card from another plan, and creates next week on demand.
  - Vitest `plan.test.ts`: `planLines` skips `ingredients_bought` cards. Plus
    the pure "which cards start ticked" helper, unrated true and rated false.
  - Vitest `PlanPage.test.tsx`: the finish button is gone, and the cooked
    button shows or hides on `cooked_at`. The existing "Finish shopping
    appears once a list exists" test moves to `ShoppingPage.test.tsx`.
  - Vitest `CookedSheet` test: the pre-ticks, the checkbox showing only for
    ticked cards, and the payload sent.
  - e2e: on the phone, finish shopping from the list, then mark cooked with
    one unrated recipe moved and its ingredients left off next week's list.
- **Rollback notes:** The columns are additive with defaults. Rolling the app
  back leaves `finish_plan` without the cooked stats (the old UI still works,
  it just doesn't count cooks). Re-applying 0016's body restores the old
  behaviour.

## Implementation notes

- Pre-ticking is a pure helper in `plan.ts`, `startsTicked(card) =
  card.recipe.rating === null`, so the default stays testable and easy to
  change.
- `finish_cooking` order: guarded `update plans set cooked_at = now() where
  id = p_plan_id and cooked_at is null returning household_id, week_start`.
  If no row comes back, return null, or raise `P0002` if the plan doesn't
  exist (copy 0016's shape). Then validate that every move belongs to the
  plan, lock the cards, and `ensure_plan(household, week_start + 7)`. Insert
  into next week at `max(position) + row_number()` among `day is null`, then
  delete the moved cards. Finally bump stats with `where r.id in (select
  recipe_id from plan_recipes where plan_id = p_plan_id)`, which runs after
  the delete so only kept recipes count.
- `planLines` filter: `recipes.filter((r) => !r.ingredients_bought)` before the
  sort. `ListRecipe` gains the field, and `listApi.ts` selects it.
- Reuse `components/ui/sheet.tsx` and `dialog.tsx`, as `RearrangeSheet` does.
  The "add again" control is a `components/ui/checkbox.tsx` row, 48 px tall,
  matching the "Move" tick above it, rather than `components/Switch`. Don't
  add a dependency.
- The ShoppingPage button sits at the bottom of the list, below whichever
  store tab is open. A finished week shows "Shopping is done." there instead.
- Built on top of `feat/130-list-milestone-notifications` (#130, `0039`), at
  the owner's request, so both ship as 1.7.0. #130's "list finished" trigger
  ignores done plans and never touches `plan_recipes`, so the two don't
  interact.

## Open questions

All answered by the owner on #133 ("defaults are fine"):

- Rated-a-month-ago recipes: **list every card, pre-tick the unrated ones.**
- Cooked stats: **"Everything's cooked" counts the recipes that stay.**
- "Ingredients again?": **asked per recipe.**
- Timing: **the cooked button works any time, independent of Finish shopping.**

One assumption made here, not yet confirmed: the "Add its ingredients to the
list again" checkbox defaults to **off**. A meal that wasn't cooked usually means
its food is already in the kitchen.
