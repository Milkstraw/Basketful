# #77 — Servings start at the recipe's own yield, and match the plan

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#77](https://github.com/Milkstraw/Grocery-List/issues/77) |
| **Spec**       | `PLAN.md` §3 (`households`), §4.5 "Servings, not multipliers" |
| **Migration**  | none (`households.default_servings` stays, unused) |
| **Depends on** | nothing |
| **Blocks**     | nothing |
| **Status**     | In progress |

## Context

Every servings stepper starts at the household's **Default servings** (4), not
at what the recipe makes. An 8-serving recipe added from the library is planned
at 0.5x and the list buys half; a recipe planned at 8 and opened from the Plan
tab shows 4, so the page, Cook mode and the list disagree.

- **Today:**
  - `src/features/recipes/RecipeDetailPage.tsx` — `servings = wanted ??
    defaults.data?.defaultServings ?? 4`; the multiplier is `servings /
    version.servings`. "Add to this week" saves what the stepper shows.
  - `src/features/recipes/AddRecipePage.tsx` — a tap on a card saves
    `servingsMultiplier(defaultServings, recipe.versionServings)`.
  - `src/features/plans/PlanPage.tsx` — the card and its "Open recipe" menu
    item link to `/recipes/:id` (`?version=` on the card only), with nothing
    that says which plan card the page came from.
  - `src/features/recipes/CookModePage.tsx` — `?servings=`, else
    `version.servings ?? defaultServings ?? 4`.
  - `src/features/recipes/detailApi.ts` `usePlanDefaults` reads
    `households.default_servings` alongside the user's week start and units.
  - `src/features/settings/DefaultServingsSection.tsx` edits it.
  - **Already right:** the plan card's sheet (`CardSheet` in `PlanPage.tsx`)
    starts from `cardServings(recipe)` and saves through `useUpdatePlanRecipe`
    (`src/features/plans/api.ts`), which regenerates a generated list.
- **Files touched:** the five above, `src/app/pages.tsx` (drops the Settings
  row), `src/features/plans/AddToWeekSheet.tsx` (no servings count for an
  unknown yield), `src/features/plans/plan.ts` (`cardLink`, `plannedFor`),
  `src/lib/servings.ts` (`servingsFor`, `stepPlannedServings`), a new
  `src/features/recipes/plannedServings.ts` (the page's servings and the
  debounced save), `PLAN.md` §3 and §4.5, release notes, and the tests named
  below.
- **Files read for reference:** `src/features/plans/plan.ts` (`cardVersion`,
  `cardServings`), `src/lib/servings.ts` (`servingsMultiplier`),
  `src/features/recipes/cookMode.ts` (`returnServings`).

## Decided (owner, 2026-10-02)

1. Changing servings on a recipe page opened from a plan card updates that
   card, the same as changing it in the card's sheet. A generated list
   regenerates to match.
2. Settings → Default servings is removed. The `households.default_servings`
   column stays, unused, so no migration.

## Goal

- A recipe opens, and is planned, at its own yield (1x).
- A recipe opened from a plan card shows that card's servings, and changing
  them there changes the card.

## Non-goals

- Changing recipes already on a plan. They keep their servings until someone
  changes them.
- A per-recipe "usual servings" memory.
- Dropping the `households.default_servings` column. The export still carries
  it (it dumps the whole household row) and the import RPC still accepts it.
- Changing the version of a plan card from the recipe page. Only servings
  follow the page.

## Acceptance Criteria

- [ ] Given a recipe that makes 8, when its page opens from the library, then
      the stepper shows **8** and the ingredients show the amounts as written
      (1x).
- [ ] Given that page (not opened from a plan), when the stepper is changed to
      4 and **Add to this week** is tapped, then the plan card says 4 servings
      (0.5x).
- [ ] Given a recipe that makes 8, when it is added to the week from the
      library without opening it, then it is planned at **8 servings (1x)**.
- [ ] Given a recipe planned at 6 servings, when it is opened from its
      Plan-tab card, then its page shows **6** and the amounts for 6, with a
      line saying which day it is planned for ("Planned for Mon 5 · changes
      update the plan"). Tapping **Cook mode** carries 6.
- [ ] Given that page, when the stepper is changed from 6 to 8, then the plan
      card shows 8 servings, and if the week's list was generated, it
      regenerates with amounts for 8.
- [ ] Given several quick taps on the stepper (6 → 7 → 8 → 9), then the plan
      ends at 9 and the list regenerates **once** after the taps settle, not
      once per tap.
- [ ] Given the same recipe is on the plan twice (Mon and Thu), when it is
      opened from the Thu card, then only the Thu card changes.
- [ ] Given a recipe page **not** opened from a plan card (library, search,
      item sources), then changing the stepper changes nothing on any plan.
- [ ] Given the plan card is removed while its recipe page is open, when the
      stepper is changed, then the page keeps working as a scratch view and
      shows no error.
- [ ] Given a recipe with unknown yield, then it opens and is planned at 1x and
      shows "yield unknown", as `PLAN.md` §4.5 already says.
- [ ] Given Settings, then there is no Default servings row, and nothing in the
      app reads `default_servings`.
- [ ] Tests cover each path above: `RecipeDetailPage.test.tsx`, the library
      add test, the Plan-tab link, and the removed Settings row.

## Edge Cases

- **null/empty:** unknown yield (`version.servings` null). The stepper only
  scales, and an unknown yield cannot scale, so the recipe page hides the
  stepper the way the card sheet already does, keeps "Yield unknown, amounts as
  written", and adds at 1x. Cook mode without `?servings=` shows
  "Ingredients" with no count. The add-to-week sheet and toast leave out the
  servings count.
- **Rounding:** the plan stores the multiplier rounded to the nearest 0.25
  (`servingsMultiplier`, unchanged). On a plan-linked page each tap moves to
  the next count that changes the stored multiplier, shown as the servings it
  stands for (`stepPlannedServings` in `src/lib/servings.ts`): a recipe making
  4 steps one at a time, one making 8 steps 8 → 10, one making 6 steps
  6 → 7.5 → 9. So the page, Cook mode and the card never disagree, and a
  single tap is never silently undone by the rounding. A page not opened from
  a card steps one serving at a time, as before.
- **Version:** the card's servings belong to its version (the original once a
  variant it used is deleted, as `cardVersion` has it). With another version
  on screen (the switcher), the page is a scratch view: the yield, no
  "Planned for" line, no save. Switching the card's version stays in the
  card's sheet.
- **duplicates/idempotency:** the link names the `plan_recipes` row, not the
  recipe, so a recipe on Mon and Thu changes only the card it was opened
  from. Saving the same multiplier twice is harmless.
- **concurrency/race:** taps are debounced (one save after the taps settle,
  ~600 ms); a pending save is flushed when the page is left (Back, Cook mode),
  and a failure still shows a toast after the page has gone. Saves run one
  after another, so two list regenerations never overlap. A tap made while a
  save is in flight is not overwritten by that save's result. A card removed while the page is open: the next save updates no
  row and does not error; the page drops the "Planned for" line and keeps the
  number the user chose.
- **Cook mode round trip:** a plan-linked page ignores the servings Cook mode
  hands back (#80) and shows the plan's, which is where the save went. Cook
  mode's link carries `planRecipe`, so its exit, when it cannot step back,
  returns to the page for the same card.
- **permissions/visibility:** the plan-card read and update go through the
  existing `plan_recipes` RLS. A card id from another household reads as
  missing, so the page is a scratch view.

## Output / Deliverables

- **API / DB / UI changes:**
  - Plan card and "Open recipe" link to
    `/recipes/:id?version=<card version>&planRecipe=<plan_recipes.id>`.
  - Recipe page reads `planRecipe`, loads that card (`plan_recipes` with its
    plan's `week_start`), shows its servings and the "Planned for" line, and
    saves stepper changes through `useUpdatePlanRecipe`.
  - Stepper and Add to this week start at the recipe's yield.
  - Library quick-add plans at 1x.
  - `usePlanDefaults` no longer reads `households`; it returns week start and
    unit system.
  - Settings loses the Default servings row; `DefaultServingsSection.tsx` is
    deleted.
  - `PLAN.md` §3 marks `default_servings` unused, §4.5 says the stepper starts
    at the recipe's yield and a plan-linked recipe page edits its card.
- **Test checklist:** (the e2e flow is `e2e/servings-follow-recipe.spec.ts`)
  - `RecipeDetailPage.test.tsx`: opens at the yield; add at 4 of 8 is 0.5x;
    plan-linked page shows planned servings, the "Planned for" line and Cook
    mode carries them; one debounced save for several taps with the right
    card id; not plan-linked never saves; removed card is a scratch view;
    unknown yield hides the stepper and adds at 1x.
  - `AddRecipePage.test.tsx`: a library tap plans at 1x.
  - `PlanPage.test.tsx`: the card and Open recipe link carry `planRecipe` and
    the card's version.
  - `CookModePage` unknown-yield heading (`CookModeHistory.test.tsx` or a new
    case).
  - Settings: no Default servings row (`App.test.tsx` or a pages test).
- **Rollback notes:** pure front-end; revert the branch. The column was never
  touched.

## Implementation notes

- The card link uses `cardVersion(recipe)` so a card with a null `version_id`
  opens on the original, the version the list was built from, rather than the
  viewer's preferred variant.
- Put the plan-card query under the `['plans', …]` key so
  `useUpdatePlanRecipe`'s invalidation refreshes it.
- The stepper's value comes from a ref as well as state, so two taps in one
  tick both count and the debounced save sends the last value.
- TanStack runs the hook's `onSettled` (the plan invalidation) before the
  `mutate` call's own `onSuccess`, so by then the card query has the saved
  row.

## Open questions

- None open. Assumptions made where the issue is silent: the unknown-yield
  stepper is hidden, a plan-linked stepper steps to what the plan can hold,
  and another version on screen unlinks the page (all above).
