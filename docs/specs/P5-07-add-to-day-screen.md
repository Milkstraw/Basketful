# P5-07 — Add a recipe to a day: its own screen

|                   |                                                         |
| ----------------- | ------------------------------------------------------- |
| **Phase / tasks** | P5 — P5-07                                              |
| **Spec**          | `PLAN.md` §4.5a, §4.5, §4.1, §12                        |
| **Depends on**    | nothing                                                 |
| **Blocks**        | `P5-08-09-recipe-form-chrome.md` (its detail-page half) |
| **Status**        | Not started                                             |

## Context

**Today.** The "+" on a plan day row navigates to the library with query
parameters — `src/features/plans/PlanPage.tsx:625`:

```ts
const pick = (day: number | null) => navigate(`/recipes?pick=${week}&day=${day ?? 'u'}`);
```

`LibraryPage` reads those parameters (`src/features/recipes/LibraryPage.tsx:285-288`),
switches its heading to "Pick a recipe for …" (`:427`), and appends the same
parameters to every card's link (`:97-106`, `:559`), so a card is still a link
to the recipe. Choosing a meal therefore costs: tap "+", tap a card, read the
whole recipe, scroll past every ingredient and step, tap "Add to this week" at
the bottom. Four screens and a scroll to put a known recipe on a night. The nav
pill stays visible the whole time, inviting the user to leave the errand
half-done.

`PLAN.md` §4.5a is the spec for the replacement; read it before starting.

**Files touched**

- `src/features/recipes/AddRecipePage.tsx` — **new.** The screen.
- `src/features/recipes/AddRecipePage.test.tsx` — **new.**
- `src/App.tsx` — the new route, inside `AuthGate` and **outside** `AppShell`,
  beside the existing `/recipes/:id/cook` route.
- `src/features/plans/PlanPage.tsx` — `pick()` navigates to the new route.
- `src/features/recipes/LibraryPage.tsx` — delete picker mode.
- `src/features/recipes/RecipeDetailPage.tsx` — accept `?day=` alongside the
  existing week parameter so its own add button finishes the job and returns.
- `e2e/recipes.spec.ts` — three-tap add.

**Files read for reference**

- `src/features/recipes/library.ts` — `parseLibraryParams`, `libraryParams`,
  `filterRecipes`, `sortRecipes`, `cardMeta`, `TAG_FAMILIES`. Pure; reuse as-is.
- `src/features/recipes/libraryApi.ts` — `useLibrary`, `useSearchIds`,
  `useSignedImageUrls`.
- `src/features/recipes/detailApi.ts:232` — `useAddToWeek`, including the
  `refetchType: 'all'` comment that P3-11 exists for. Do not weaken it.
- `src/features/plans/weeks.ts` — `dayLabel`, `isDateString`, `addDays`.
- `src/features/recipes/CookModePage.tsx` — the existing full-screen,
  no-nav-pill page; copy its shell shape (back button, page container).

## Goal

- One screen at `/plan/:weekStart/add/:day` that puts a known recipe on a
  night in three taps: "+", the card, done.
- The screen carries the library's search and filters (§4.1) with their state
  in the URL, because choosing from a hundred recipes without them is
  scrolling.
- A one-tap add gets a one-tap undo.
- The deliberate path — open the recipe, read it, then add — survives as a
  second route off the card, not as the only one.
- `LibraryPage` loses `?pick=` entirely: the picker heading, the picker
  parameters, and the card-link parameter that existed only for it.

## Non-goals

- No servings step on this screen. Servings and version are already editable
  on the plan card afterwards, which is where somebody who cares is looking.
  Add at the household default, exactly as `AddToWeekSheet` does today.
- Not touching `AddToWeekSheet` (the library's own "Add to this week" flow,
  P2-03). That entry point stays.
- No new RPC. `add_recipe_to_week` already takes `p_day`.
- No breakfast/lunch/dinner slots (a `PLAN.md` "Later" item).
- No multi-select "add three recipes at once".

## Acceptance Criteria

- [ ] Given a plan week `2026-09-20` with Monday empty, when the user taps the
      day row's "+", then the app navigates to `/plan/2026-09-20/add/1` and the
      floating nav pill is not rendered.
- [ ] Given the add screen for day 1, when it renders, then the header reads
      "Add to MON 21" built from `dayLabel(weekStart, day)` and an X button
      returns to `/plan/2026-09-20`.
- [ ] Given the add screen for `day = 'u'`, when it renders, then the header
      reads "Add to Unscheduled".
- [ ] Given the add screen, when the user taps a recipe card's body, then
      `useAddToWeek` is called once with that recipe, its active version, the
      screen's `weekStart`, the household default servings multiplier, and
      `day: 1` (or `day: null` for Unscheduled) — and the recipe detail page is
      never rendered.
- [ ] Given an add to a numbered day succeeded, when the mutation resolves,
      then the screen closes to `/plan/:weekStart` and a toast reads
      "Added to MON 21" with an Undo action.
- [ ] Given an add to Unscheduled succeeded, when the mutation resolves, then
      the screen **stays open** (a pile takes more than one) and the same toast
      appears reading "Added to Unscheduled".
- [ ] Given the "Added to …" toast, when the user taps Undo, then the plan
      recipe just created is removed and the plan query refetches; a second tap
      on Undo does nothing.
- [ ] Given the add screen, when the user taps the card's open-recipe icon,
      then the app navigates to `/recipes/:id?week=<weekStart>&day=<day>` and
      that page's "Add to this week" adds to that day and returns to
      `/plan/:weekStart`.
- [ ] Given the add screen, when the user types in search and selects a
      cuisine filter, then the URL carries both (`libraryParams`) and the grid
      shows only matching recipes; reloading the URL restores them.
- [ ] Given `/plan/not-a-date/add/9`, when it loads, then the user is
      redirected to `/plan` rather than seeing a broken screen.
- [ ] Given a day that already has its meal, when the plan renders, then no
      "+" is offered for it (unchanged behaviour — confirm it still holds).
- [ ] Given the repo, when `src/` is searched for `pick=`, then nothing
      matches.
- [ ] `npm run lint && npm run typecheck && npm test` pass.

## Edge Cases

- **null/empty:** an empty library shows the library's existing `EmptyState`
  with a route to `/recipes/import`, not a blank screen. A search matching
  nothing shows the "no matches" state the library already has. Archived
  recipes stay hidden by default, as in the library.
- **duplicates/idempotency:** the same recipe may legitimately be added to
  Unscheduled twice; do not dedupe. Guard the double-tap instead: while the
  mutation is pending, further card taps are ignored (`isPending` on the
  mutation, not a per-card flag), so one impatient double-tap cannot create two
  rows.
- **concurrency/race:** the other phone may fill the day between the screen
  opening and the tap. `add_recipe_to_week` is the authority — if it refuses
  (day taken), show an error toast and leave the screen open rather than
  closing onto a plan that does not show the add. Undo deletes by the
  `plan_recipes.id` the mutation returned, so it cannot delete somebody else's
  later add.
- **permissions/visibility:** the route is inside `AuthGate`; RLS already
  scopes `useLibrary` and `add_recipe_to_week` to the caller's household. A
  curated (global, `household_id` null) recipe must **not** be addable from
  here — the library's default filter already excludes curated rows, so confirm
  the add screen inherits that and does not turn the Basketful filter on.

## Output / Deliverables

**UI changes**

- New route in `src/App.tsx`:

  ```tsx
  {/* Full screen, no nav pill (spec 4.5a), like cook mode above. */}
  <Route path="/plan/:weekStart/add/:day" element={<AddRecipePage />} />
  ```

  Inside `<Route element={<AuthGate />}>`, outside `<Route element={<AppShell />}>`,
  next to `/recipes/:id/cook`.

- `AddRecipePage`:
  - Reads `weekStart` and `day` from `useParams`; validates with
    `isDateString(weekStart)` and `/^([0-6]|u)$/.test(day)`; otherwise
    `<Navigate to="/plan" replace />`.
  - Header: a 44 px circle X button on the left (the pushed-page pattern of
    §12) and the title. Title from `dayLabel`: `Add to ${weekday} ${date}`, or
    "Add to Unscheduled".
  - Search input, filter sheet, sort menu, chips row and card grid: extract the
    block that already exists in `LibraryPage` into a shared component under
    `src/features/recipes/` and render it from both pages. A `renderCard` or
    `onPick` prop is enough to keep the tap behaviour different. Do **not**
    copy-paste the block.
  - Card: the whole card is a `<button>` that adds. A small icon button in the
    corner (Lucide, no emoji) is a `<Link>` to `/recipes/:id?week=…&day=…`.
    Both targets ≥ 48 px (§12).
  - Toast via `sonner`
    (`toast.success(label, { action: { label: 'Undo', onClick } })`), matching
    the archive toast already in `RecipeDetailPage`.

- `PlanPage`: replace the `pick()` body with
  ``navigate(`/plan/${week}/add/${day ?? 'u'}`)``.

- `LibraryPage`: delete `pickWeek`, `pickDay`, `picking`, `pickParams`, the
  `pick` prop on the card component, the picker heading branch, and the
  `dayLabel` / `isDateString` imports if nothing else uses them.

- `RecipeDetailPage`: it already reads a week parameter for the P2-03 flow;
  extend it to read `day` (`0-6` or `u`), pass it to `useAddToWeek`, and on
  success navigate to `/plan/:week`.

**API / DB changes**

- None. `add_recipe_to_week(p_recipe_id, p_version_id, p_week_start,
  p_servings_multiplier, p_day)` already exists (migration 0009) and
  `useAddToWeek` passes `p_day` when given one.
- Undo uses the existing `useRemovePlanRecipe` (`src/features/plans/api.ts:243`),
  which already calls `regenerateIfGenerated`, so an undo correctly un-does the
  shopping list as well as the plan row.

  **It needs a `plan_id` the add does not hand back.** `useRemovePlanRecipe`
  takes `{ id, planId }`, but `useAddToWeek` returns only the new
  `plan_recipes` id — it looks `plan_id` up internally and throws it away
  (`src/features/recipes/detailApi.ts:252`). Return both from that mutation
  rather than re-querying at undo time; it already has the row in hand.

**Test checklist** — `src/features/recipes/AddRecipePage.test.tsx`, Vitest +
Testing Library, mocking the api modules the way
`src/features/settings/CatalogSection.test.tsx` does:

- [ ] tapping a card calls the add mutation once with `day: 1` and does not
      navigate to the recipe
- [ ] a day add closes to `/plan/:weekStart`; an Unscheduled add does not
- [ ] the toast renders "Added to MON 21" and its Undo calls remove with the
      id the add returned
- [ ] the card's icon links to `/recipes/:id?week=…&day=1`
- [ ] typing a search term and choosing a filter narrows the grid and writes
      both into the URL
- [ ] an invalid `:weekStart` or `:day` redirects to `/plan`
- [ ] a pending add ignores a second card tap
- [ ] `src/features/plans/PlanPage.test.tsx` still passes, with its "+"
      assertion updated to the new path
- [ ] `e2e/recipes.spec.ts` gains: from the plan, tap a day's "+", tap a card,
      assert the recipe is on that day — three taps, no scrolling

**Rollback notes**

- Pure front-end; no migration, and the rows written are the same shape
  `AddToWeekSheet` already writes. Reverting the commit restores `?pick=` with
  no cleanup.
- The one durable change is the URL shape. If the route is reverted after
  shipping, a bookmarked `/plan/…/add/…` falls through to the catch-all
  `<Navigate to="/recipes" replace />`, which is acceptable.

## Implementation notes

- **Order of work:** build `AddRecipePage` and its route first with
  `LibraryPage` untouched, get its tests green, then switch `PlanPage` over,
  then delete picker mode last. The app works at every commit.
- **The shared library grid is the only refactor allowed here.** No "picker
  mode" config object, no strategy prop bag. One component, two call sites, one
  callback.
- Version to add: the same choice `AddToWeekSheet` makes today (the user's
  active version via `recipe_view_prefs`, falling back to the original). Reuse
  its helper rather than re-deciding.
- Multiplier: the household default over the recipe's own servings, rounded to
  the nearest 0.25 with a 0.25 minimum — `src/lib/servings.ts` already has
  this; do not re-derive it. `usePlanDefaults` supplies the default.
- Motion: the new route is outside `AppShell`, so it is outside the shell's
  transition group. Check how cook mode behaves and match it; add
  `data-motion-group` to the card grid only if cook mode's equivalent has it.
- 48 px: the card's add target is the whole 196 px card, so the icon button
  inside it is the one to check.

## Open questions

- The icon on the card that opens the recipe: §4.5a says "an icon", not which.
  Pick a Lucide glyph that is not already the card's own arrow circle, and say
  which one in the commit message.
