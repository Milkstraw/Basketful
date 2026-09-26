# Specs

One file per piece of work, written **before** the code. `PLAN.md` is the
spec for the product; these are the specs for the changes, at the level of
detail somebody picking up a task needs and no more.

## The rule

**Every implementation, update, and bug fix gets a spec file here before any
code is written.** Not a paragraph in a commit message, not a plan held in a
conversation — a file, in this folder, that survives the session that wrote it.
`docs/TASKS.md` stays the ordered list of what to do; a spec says what "done"
means for one of its entries.

Small change? The spec is short. Skipping it is what turns a small change into
an argument three weeks later about what it was supposed to do.

## Using the template

Copy `TEMPLATE.md`, name the file after the task ids it covers, and fill it in.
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

- **Migration numbers.** Four specs say "next free number". Claim yours in the
  spec's header table the moment you start (`Migration: 0024`), so the next
  person reads it rather than guessing the same number. A collision is only
  found at `supabase db reset`, by which point both branches have tests written
  against it.
- **`src/types/database.ts` is generated.** Three specs regenerate it. Never
  resolve a merge conflict in it by hand — take either side, then re-run
  `npm run db:types` and commit the result.

## Phase 5–8 specs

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

Five chains start with nothing blocking them: P5-07, P5-10, P7-01/02, P8-01/02,
and P6. They can be picked up in any order, or at the same time.

Outside the chains: [FIX — the test clock](FIX-test-clock.md) pins `Date` for
the whole suite. It landed on `P5-P8`; a chain branched before it needs
`git merge P5-P8` or its CI stays red.

[P9-01 — one week start for the household](P9-01-household-week-start.md) is
written and **not built**: `week_start_dow` is per user while plans are per
household, so two members can hold different grids over one plan.

[FIX — a redirect cancels the exit](FIX-redirect-cancels-page-transition.md) has
landed: `/plan` and `/shop` are redirect-only routes, and a `REPLACE` used to
cancel the screen already leaving, so every hop onto Plan or Shop lost its
swipe once the week was cached. One branch in `PageTransition.tsx`.

P7-07 is written but **deliberately deferred** — pick it up when a sign-up is
actually missed, not before.
