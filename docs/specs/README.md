# Specs

`PLAN.md` is the spec for the product; these are the specs for the changes,
at the level of detail somebody picking up the work needs and no more.

## The rule

**Nothing gets built without written acceptance criteria. The size of the
change decides whether they live in the GitHub issue or in a file here.**
Not a paragraph in a commit message, not a plan held in a conversation —
something that survives the session that wrote it.

| Kind of work | Where the spec lives |
| --- | --- |
| **Small** — one area, obvious fix, no migration, RLS, or RPC change | **The issue body.** Context, Given/When/Then acceptance criteria, non-goals. The bug and feature forms ask for exactly that. |
| **Everything else** — a feature, a migration, an RLS policy or RPC, more than one screen | **A file here**, `<issue#>-<slug>.md`, written from `TEMPLATE.md` as the branch's first commit and linked from the issue. The file is the source of truth; the issue points at it. |
| **Unsure** | Start in the issue. If writing the criteria shows it is bigger, promote it to a file before writing code. |

Whichever home it has, two parts are never skipped: **acceptance criteria**
that are checkable and each end up tied to a test or a named manual check,
and **non-goals**, which are what stop scope creep.

Files written before issue #67 are named after their `docs/TASKS.md` ids
(`P7-01-02-...`, `FIX-...`); they stay as they are.

## Using the template

Copy `TEMPLATE.md`, name it `<issue#>-<slug>.md`, and fill it in.
Its sections are fixed: Context, Goal, Non-goals, Acceptance Criteria, Edge
Cases, Output / Deliverables, Implementation notes, Open questions.

- **Context** carries its own weight. File paths, line numbers, what the code
  does today. Anyone should be able to start from the spec and the named files
  without re-deriving the problem.
- **Acceptance criteria** are Given / When / Then and are checkable. "Works
  well" is not a criterion.
- **Non-goals** are as load-bearing as goals. Most scope creep is a goal
  nobody wrote down as excluded.
- **Open questions** get answered before building, or the assumption made gets
  written down. Never silently guessed.

## Working agreements

Two things collide when specs are picked up in parallel rather than in order:

- **Migration numbers.** Specs say "next free number". Claim yours the moment
  you start, in two places: a row in
  [`supabase/migrations/CLAIMS.md`](../../supabase/migrations/CLAIMS.md) (status
  `claimed`) and the spec's header table (`Migration: 0024`). Both go in the
  branch's first commit, so the next person reads the table rather than
  guessing the same number. When the migration file lands, flip the row to
  `merged` in the same commit. `npm test` fails on a file with no row, a number
  with two rows, or a row that disagrees with the directory
  (`src/lib/migrations/claims.test.ts`). Without it, a collision is only found
  at `supabase db reset`, by which point both branches have tests written
  against it.
- **Every migration records its number.** The last statement of a migration is
  `select public.record_schema_version(NNNN);` with its own number (#87), so the
  app can tell when the live database is behind the code. `npm test` names a
  migration that does not. The recorder exists from `0032`, so a migration
  numbered below that cannot call it on a fresh reset: claim a higher number.
- **`src/types/database.ts` is generated.** Three specs regenerate it. Never
  resolve a merge conflict in it by hand — take either side, then re-run
  `npm run db:types` and commit the result.

## Issue specs

| Spec | Issue | Status |
| --- | --- | --- |
| [#67 — Issue-per-branch workflow](67-issue-workflow.md) | [#67](https://github.com/Milkstraw/Grocery-List/issues/67) | Done |
| [#74 — Step ingredients](74-step-ingredients.md) | [#74](https://github.com/Milkstraw/Grocery-List/issues/74) | Built |
| [#84 — Recipes to check](84-recipes-to-check.md) | [#84](https://github.com/Milkstraw/Grocery-List/issues/84) | Built |
| [#99 — Paste the recipe text](99-paste-import.md) | [#99](https://github.com/Milkstraw/Grocery-List/issues/99) | Done |
| [#102 — Import a PDF](102-pdf-import.md) | [#102](https://github.com/Milkstraw/Grocery-List/issues/102) | Done |
| [#115 — Error codes](115-error-codes.md) | [#115](https://github.com/Milkstraw/Grocery-List/issues/115) | In progress |
| [#120 — Import pages](120-import-pages.md) | [#120](https://github.com/Milkstraw/Grocery-List/issues/120) | Done |
| [#73 — Quick-add picks a category](73-quick-add-categorize.md) | [#73](https://github.com/Milkstraw/Grocery-List/issues/73) | Done |
| [#133 — Finish shopping on the list, "Everything's cooked" on the plan](133-cooked-and-finish.md) | [#133](https://github.com/Milkstraw/Grocery-List/issues/133) | Done |
| [#77 — Servings follow the recipe](77-servings-follow-recipe.md) | [#77](https://github.com/Milkstraw/Grocery-List/issues/77) | In progress |

## Phase 5–8 specs (historical)

These were built as lettered chains on the `P5-P8` branch, merged into `main`
in 69b3087. The Status column repeats each file's status line.

| Spec | Tasks | Depends on | Status |
| --- | --- | --- | --- |
| [P5-07 — Add-to-day screen](P5-07-add-to-day-screen.md) | P5-07 | — | Done |
| [P5-08/09 — Recipe form chrome](P5-08-09-recipe-form-chrome.md) | P5-08, P5-09 | P5-07 (detail-page half only) | Done |
| [P5-10 — Import recipe notes](P5-10-import-recipe-notes.md) | P5-10 | — | Done |
| [P6 — Session durability](P6-session-durability.md) | P6-00…P6-05 | P0-11 log check (owner) | Done |
| [P7-01/02 — Admin foundation](P7-01-02-admin-foundation.md) | P7-01, P7-02 | — | Done |
| [P7-03/04 — Households and recipes](P7-03-04-admin-households-recipes.md) | P7-03, P7-04 | P7-01/02 | Done |
| [P7-05/06 — The /admin screen](P7-05-06-admin-screen.md) | P7-05, P7-06 | P7-01/02, P7-03/04 | Done |
| [P7-07 — Sign-up notification](P7-07-signup-notification.md) | P7-07 | P7-01/02 | **Deferred**: pick it up when a sign-up is actually missed, as an issue that links this spec |
| [P8-01/02 — Home page groundwork](P8-01-02-home-page-groundwork.md) | P8-01, P8-02 | — | Done, except the existing-install check (needs production) |
| [P8-03/04 — The home page](P8-03-04-home-page.md) | P8-03, P8-04 | P8-01/02 | Done, manual device checks pending |

## Fixes and other specs

Written before the issue-per-branch workflow (#67), so named for what they
fix. The Status column repeats each file's status line.

| Spec | Status | What it is |
| --- | --- | --- |
| [FIX — the test clock](FIX-test-clock.md) | Done | Pins `Date` for the whole suite. A chain branched before it needs `git merge P5-P8` or its CI stays red. |
| [FIX — detail action row overflow](FIX-detail-action-row-overflow.md) | Done | Puts Cook mode and Edit back on screen at the foot of the recipe detail page. |
| [FIX — photo library picker](FIX-photo-library-picker.md) | Done | "Add photo" chooses from Photos or Files, not only the camera. |
| [FIX — a redirect cancels the exit](FIX-redirect-cancels-page-transition.md) | Done | `/plan` and `/shop` are redirect-only routes, and a `REPLACE` used to cancel the screen already leaving. One branch in `PageTransition.tsx`. Revised after review (#88): a redirect that lands back on the screen being held (a re-tap on Plan or Shop) commits instead of swiping. |
| [FIX — the deep-link round-trip test](FIX-flaky-authgate-round-trip.md) | Done | An explicit timeout and a `sessionStorage` assertion on the one `AuthGate` test that mounts twice. |
| [FIX — open on the current week](FIX-open-on-current-week.md) | Done | Plan and Shop always open the week containing today. |
| [FIX — week start day shifts plans](FIX-week-start-dow-shifts-plans.md) | Done | Migration 0029: changing the start day moves every plan onto the new grid. |
| [FIX — compound amounts](FIX-compound-amounts.md) | Done | Sums `¼ cup + 2 tbsp` style amounts (Mealime) into one quantity instead of leaving `+ 2 tbsp` in the ingredient name. |
| [REL-01…05 — version and release notes](REL-01-05-release-notes.md) | Built | Migration 0031: the version in Settings, a "What's new" card after each release, and a banner when a newer build is waiting. |
| [P9-01 — one week start for the household](P9-01-household-week-start.md) | Not started | Written, **not built** (issue #72): `week_start_dow` is per user while plans are per household, so two members can hold different grids over one plan. |
| [LATER — quick-add picks a category](LATER-quick-add-categorize.md) | Superseded | The owner note behind #73; built from [73-quick-add-categorize.md](73-quick-add-categorize.md). |
| [TEST-01 — hermetic pgTAP](TEST-01-hermetic-pgtap.md) | Partly done | `0004_seed` is scoped to the seed household; the pollution harness and the second CI pass are not built. |
