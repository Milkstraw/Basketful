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
- **`src/types/database.ts` is generated.** Three specs regenerate it. Never
  resolve a merge conflict in it by hand — take either side, then re-run
  `npm run db:types` and commit the result.

## Issue specs

| Spec | Issue | Status |
| --- | --- | --- |
| [#67 — Issue-per-branch workflow](67-issue-workflow.md) | [#67](https://github.com/Milkstraw/Grocery-List/issues/67) | Done |
| [#74 — Step ingredients](74-step-ingredients.md) | [#74](https://github.com/Milkstraw/Grocery-List/issues/74) | Built |
| [#84 — Recipes to check](84-recipes-to-check.md) | [#84](https://github.com/Milkstraw/Grocery-List/issues/84) | Built |

## Phase 5–8 specs (historical)

These were built as lettered chains on the `P5-P8` branch, merged into `main`
in 69b3087.

| Spec                                                                     | Tasks                        | Depends on                       |
| ------------------------------------------------------------------------ | ---------------------------- | -------------------------------- |
| [P5-07 — Add-to-day screen](P5-07-add-to-day-screen.md)                  | P5-07                        | —                                |
| [P5-08/09 — Recipe form chrome](P5-08-09-recipe-form-chrome.md)          | P5-08, P5-09                 | P5-07 (detail-page half only)    |
| [P5-10 — Import recipe notes](P5-10-import-recipe-notes.md)             | P5-10                        | —                                |
| [P6 — Session durability](P6-session-durability.md)                      | P6-00…P6-05                  | P0-11 log check (owner)          |
| [P7-01/02 — Admin foundation](P7-01-02-admin-foundation.md)              | P7-01, P7-02                 | —                                |
| [P7-03/04 — Households and recipes](P7-03-04-admin-households-recipes.md) | P7-03, P7-04                | P7-01/02                         |
| [P7-05/06 — The /admin screen](P7-05-06-admin-screen.md)                 | P7-05, P7-06                 | P7-01/02, P7-03/04               |
| [P7-07 — Sign-up notification](P7-07-signup-notification.md)             | P7-07 — **deferred**         | P7-01/02                         |
| [P8-01/02 — Home page groundwork](P8-01-02-home-page-groundwork.md)      | P8-01, P8-02                 | —                                |
| [P8-03/04 — The home page](P8-03-04-home-page.md)                        | P8-03, P8-04                 | P8-01/02                         |

Outside the chains: [FIX — the test clock](FIX-test-clock.md) pins `Date` for
the whole suite. It landed on `P5-P8`; a chain branched before it needs
`git merge P5-P8` or its CI stays red.

[FIX — detail action row overflow](FIX-detail-action-row-overflow.md) puts
Cook mode and Edit back on screen at the foot of the recipe detail page.
[FIX — photo library picker](FIX-photo-library-picker.md) lets "Add photo"
choose from Photos or Files, not only the camera.
[LATER — quick-add picks a category](LATER-quick-add-categorize.md) is an owner
note for a later patch, not yet scheduled.

[P9-01 — one week start for the household](P9-01-household-week-start.md) is
written and **not built**: `week_start_dow` is per user while plans are per
household, so two members can hold different grids over one plan.

[FIX — a redirect cancels the exit](FIX-redirect-cancels-page-transition.md) has
landed: `/plan` and `/shop` are redirect-only routes, and a `REPLACE` used to
cancel the screen already leaving, so every hop onto Plan or Shop lost its
swipe once the week was cached. One branch in `PageTransition.tsx`. Revised
after review (#88): a redirect that lands back on the screen being held (a
re-tap on Plan or Shop) commits instead of swiping.

[REL-01…05 — version and release notes](REL-01-05-release-notes.md) (migration
0031): the version in Settings, a "What's new" card after each release, and a
banner when a newer build is waiting.

[FIX — compound amounts](FIX-compound-amounts.md) sums `¼ cup + 2 tbsp`
style amounts (Mealime) into one quantity instead of leaving `+ 2 tbsp` in
the ingredient name.

P7-07 is written but **deliberately deferred** — pick it up when a sign-up is
actually missed, not before, as an issue that links this spec.
