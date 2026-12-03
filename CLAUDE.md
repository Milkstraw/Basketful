# Basketful — builder notes

You are building Basketful, a private meal-planning and grocery-list web app
for a two-person household.

## Where things are

- `PLAN.md` is the product spec, about 1,800 lines. Before writing code,
  read the sections the work touches rather than the whole file:

  | The work touches                   | Read                                                 |
  | ---------------------------------- | ---------------------------------------------------- |
  | Tables, migrations, RLS, RPCs      | §3 data model, §5 auth and access                    |
  | A feature                          | its part of §4, its entries in §6, its screen in §7 |
  | Anything visual                    | §12 design, then `docs/STYLE.md`                     |
  | Anything that moves                | `docs/design/motion.md`; the list: `docs/specs/144-live-list-motion.md` |
  | UI copy or code style              | `docs/STYLE.md` Voice and copy, Code style                               |
  | Tests                              | §10 test plan                                        |
  | A new dependency                   | §2 stack                                             |
  | Where a file goes                  | §9 repo layout                                       |
  | The admin portal or the home page  | §14, §15                                             |

  §8 is the finished phase plan. Of §13, only the premium tier is built
  (#146, `docs/specs/146-plan-tiers.md`); the rest is not to be built.
  When `PLAN.md` and your instinct disagree, `PLAN.md` wins.
  When it is silent on a detail the acceptance criteria leave open, pick the
  simplest option, note it in your final message, and keep going. Ambiguous
  acceptance criteria are different: ask on the issue (step 4 below).
- `README.md` covers setup, local development, and operations. This file is
  the rulebook for people and agents alike; `CONTRIBUTING.md` points here.
- **GitHub Issues are the work queue.** Every bug and feature is an issue
  before it is code. See "How work flows" below.
- `docs/specs/` holds the spec files for work too big to specify in an issue
  body. `docs/specs/README.md` says when a file is needed and
  `docs/specs/TEMPLATE.md` is the shape.
- `docs/TASKS.md` is the frozen record of phases 0–8. Read it for history;
  do not add new tasks to it.
- `docs/STYLE.md` is the style guide: tokens with their dark values, contrast,
  components, patterns, motion, accessibility, voice and copy, code style.
  `PLAN.md` §12 decides the design; the guide applies it.
- `docs/design/reference-dribbble.jpg` is the visual reference and
  `docs/design/mockups/*.dc.html` are the five screen mockups and the app
  icon. Section 12 of the spec lists the exact colors, type, and component
  sizes lifted from them; use those values, do not re-derive from the image.

## How work flows

1. **Issue first.** Every bug, feature, and chore starts as a GitHub Issue in
   `Milkstraw/Grocery-List`. If the owner asks for something in chat and no
   issue exists, open one (`/new-issue`) and label it. Search open issues
   first to avoid duplicates.
   **The `ready` label is the only go signal.** The owner applies it (or
   tells you to) once they have approved the acceptance criteria. Never build
   an issue without `ready`, and never apply it on your own judgement — draft
   the criteria, ask, and wait.
   The owner can waive the issue for a chore in chat; say so in the commit
   messages and the PR. Dependabot's grouped update PRs need no issue.
2. **Acceptance criteria before code, sized to the work.**
   - **Small** (one area, obvious fix, no schema/RLS/RPC change): the spec is
     the issue body — context, Given/When/Then acceptance criteria,
     non-goals. If the issue lacks them, add them as a comment and get a nod
     before building.
   - **Everything else** (a feature, a migration, an RLS policy or RPC, more
     than one screen): write
     `docs/specs/<issue#>-<slug>.md` from the template as the branch's first
     commit and link it from the issue. The file is the source of truth; the
     issue points at it.
   - **Unsure:** start in the issue. If writing the criteria shows it is
     bigger, promote it to a spec file before writing code.
3. **One branch per issue, from the latest `main`.** Name it
   `<type>/<issue#>-<slug>` where type is `fix`, `feat`, `chore`, or `docs`
   (for example `fix/47-ingredient-row-overflow`). If the session was started
   on an assigned branch (`claude/...`), use that branch instead and carry the
   issue number in every commit and the PR. One issue per branch; do not fold
   unrelated fixes in — open another issue. The exception is a batch of small
   fixes the owner asks for together: name every issue in the commits and
   the PR.
4. **Work in the open, but no PR yet.** Commit and push to the issue branch
   as you go. Post short progress notes or questions on the issue, not in a
   PR. When the acceptance criteria are ambiguous, ask on the issue, add
   `needs-info`, and stop — do not guess. Leave `ready` on; remove
   `needs-info` once answered.
5. **Open the PR only when it is ready to test on a deploy preview.** That
   means every acceptance criterion is met and has a test or a named manual
   check, the push gate below passes, and `/code-review` has been run on the
   diff with real findings fixed. Then open one PR against `main` using
   `.github/pull_request_template.md`: `Closes #<n>`, the spec link, the
   deploy-preview test steps, and the checks run. Netlify builds the preview
   from the PR.
6. **After the PR is open, drive it to green.** Watch CI, the deploy preview,
   and review comments; fix and push until green. The owner tests on the
   preview and merges — never merge your own PR. The merge closes the issue.

Labels: `bug`, `feature`, `chore` (kind); `ready` (approved, build it),
`needs-info` (waiting on the owner), `blocked` (waiting on another issue),
`ready-for-preview` (PR open, test it). Apply `ready-for-preview` to the issue
when the PR opens.

**Parallel work.** At most about three issues in progress at once, and only
one that touches the schema (a migration, `src/types/database.ts`). Two
schema branches claim the same migration number and both regenerate the
types file. Claim yours in `supabase/migrations/CLAIMS.md` (and the spec's
header table) in the branch's first commit; `npm test` checks the table
against the files. If another schema issue already has an open branch, leave yours
`ready` and wait.

## Rules that are not negotiable

- No code without written acceptance criteria — in the issue body or a spec
  file, as above. Not a paragraph in a commit message, not a plan held in a
  conversation.
- Schema changes only through `supabase/migrations/*.sql`. Never change the
  schema in the Supabase dashboard. Regenerate `src/types/database.ts` after
  every migration.
- Every migration ends with `select public.record_schema_version(NNNN);`, its
  own number, so the app can tell when the live database is behind. `npm test`
  fails and names a migration that does not.
- Multi-table writes go through Postgres RPC functions, never client-side
  sequences of inserts.
- Row-level security on every household table. The service-role key is used
  only inside Netlify functions, never shipped to the browser.
- Pure logic (`src/lib/**` apart from `supabase.ts` and the browser helpers,
  `src/features/tagging/**`, `netlify/functions/lib/extract/**`) takes plain
  data in and returns plain data out. No Supabase calls inside it. Every pure module has Vitest tests
  before the feature that uses it is considered done.
- Never skip, disable, or quarantine a failing test to get green.
- Do not add dependencies beyond the ones section 2 of the spec names
  without saying why in the commit message.
- No emoji in the UI. Icons are Lucide.
- Every tap target a thumb hits in the store is at least 48 px.

## Before every push

```
npm run lint && npm run typecheck && npm test
```

All three must pass. If a Playwright smoke test exists for the area you
touched, run it against `npm run dev:local` too (`npx supabase start` first).
The suite runs in WebKit; where only Chromium is installed, as in cloud
sessions, skip the local run and read the PR's `e2e` job instead.

If you changed `src/lib/ingredients/**`, the step matcher, or the allergy groups, and the
owner has shared a Settings export, also run
`npm run check:export -- <path-to-export>` and read the totals it prints (add
`--compare <the previous report>` to see only the lines that changed). The export
stays outside the repo: the script refuses to write the report anywhere inside it,
and `.gitignore` covers `*.zip` and `basketful-export*`. It is household data: never
commit it or a report built from it, and never post either on GitHub. Share the
report with the owner in chat.

`npm test` also holds the ingredient parser to a sample of 2,000 labelled lines
(#117, `corpusReport.test.ts`): a line that newly goes wrong fails by name. When a
change fixes some, `npm run check:corpus -- --baseline` rewrites the allowed lines;
commit it with the fix. `npm run check:corpus` prints the totals and examples.

CI runs the whole Playwright suite (`npm run test:e2e`, an iPhone 13 in
WebKit) on every PR and on `main`, in the `e2e` job; a failure uploads the HTML
report and traces as the `playwright-report` artifact. **Whenever a phone flow
breaks, add an `e2e/` test that fails on the bug and passes on the fix**, in
the same branch as the fix.

A `pre-push` hook in `.githooks/` refuses any push to `main`: all work lands
through a PR from its issue branch. `npm install` points git at it; to wire it
up by hand, `git config core.hooksPath .githooks`.

## Traps already hit

Each of these cost a session time once. Read the ones for the area you are in.

**Unit tests (Vitest, jsdom)**

- jsdom lays nothing out and has no `Element.animate`, `matchMedia` or
  `CSS.escape`. Every `getBoundingClientRect()` is zeros, and
  `motionEnabled()` is false, so motion is off unless a test turns it on the
  way `enableMotion()` in `src/app/PageTransition.test.tsx` does. Guard
  browser-only calls (`typeof el.animate === 'function'`) rather than
  polyfilling them.
- jsdom's selector engine returns nothing for an attribute value containing
  `&` (`[data-aisle="Dairy & Eggs"]`). Filter on `el.dataset` instead.
- One `act()` renders once, at its end. Code that reads what is on screen
  between timers (a poll, a "has it settled" check) needs the clock advanced
  in separate `act()` calls.
- `ShoppingPage.test.tsx` and `PlanPage.test.tsx` mock `./shopApi` and `./api`
  whole. A new export the page uses must be added to the mock, or every test
  in the file fails with "no export defined on the mock".
- `AuthGate.test.tsx` "the deep link survives a round trip" can time out when
  the machine is busy (`docs/specs/FIX-flaky-authgate-round-trip.md`). Rerun
  it alone before treating it as a regression; never skip it.

**React and lint**

- The lint rules refuse `setState` called straight from an effect. State that
  follows from a prop or query changing is worked out during render (compare
  with the previous value held in state, then set), as `useListMotion.ts`
  does for a row's hold. Effects are for timers, the DOM and other systems.
- A child's layout effect runs before its parent's. If a parent has to change
  what the children render before they measure anything, do it in render.
- React moves a keyed row's DOM node when the list reorders, and a moved node
  restarts its CSS animations. Take the triggering attribute off once the
  animation has ended (`onAnimationEnd` in `ItemRow`).

**Motion**

- `TransitionStage` writes `data-page-phase`, `data-motion-key`,
  `data-motion-hold` and `data-motion-item` itself, from a layout effect and
  a `MutationObserver`. Do not set them in JSX. `e2e/motion.spec.ts` reads
  them to know when a screen has settled.
- The first children of the stage are the items that rise. A wrapper that
  should hand its children over instead takes `data-motion-group`.
- Values written twice by hand are held together by `src/app/inSync.test.ts`:
  the loading screen's colours in `index.html` against the tokens in
  `src/index.css`, and the list keyframe durations against `LIST_MOTION`.
  The page-transition durations are repeated between `src/app/motion.ts` and
  `src/index.css` with only a comment; change both.

**The loading screen**

- `#splash` in `index.html` is a sibling of `#root`. It comes down on the
  app's first commit unless a mounted `<SplashHold />` is holding it
  (`src/app/splash.ts`). A screen that renders nothing while it loads should
  render `<SplashHold />`, not `null`.

**Playwright on Windows**

- `npm run e2e:serve` (and so `npm run test:e2e`) cannot start under cmd: the
  script sets `NODE_ENV=` inline. From Git Bash, build and serve by hand, then
  point Playwright at it:

  ```
  NODE_ENV=development npx vite build --mode localdb --outDir dist-e2e --emptyOutDir
  npx vite preview --mode localdb --outDir dist-e2e --port 5173 --strictPort
  BASE_URL=http://localhost:5173 npx playwright test e2e/<spec>
  ```

- Specs that sign in need `npx supabase start`, which needs Docker running.
  Without it only the specs that never reach the database run
  (`e2e/splash.spec.ts`); say so in the PR and read the `e2e` job.
- Do not assert on anything that only holds for a fraction of a second (a
  row's 550 ms hold). Assert the end state with `expect.poll`, and cover the
  timing in a unit test with fake timers.

## Release notes

Users see the version from `package.json` in Settings, and a "What's new"
card after each release (spec `docs/specs/REL-01-05-release-notes.md`). The
notes live in `src/features/releases/notes.ts`.

Every PR with a change a user would notice is its own release, so each update
reaches the household with a version number and a list of what changed. A PR
with no such change (refactors, tests, admin-only and owner-only changes)
gets no release and no line.

- Add an entry at the top of `RELEASE_NOTES` with the next version and
  today's date, and set the same version with
  `npm version <x.y.z> --no-git-tag-version`, which updates `package.json`
  and `package-lock.json`. Same commit. Anything new bumps the minor number
  (1.1.0 to 1.2.0); fixes alone bump the patch number (1.1.0 to 1.1.1).
  `notes.test.ts` fails if the entry and `package.json` disagree. Do not use
  a `next` entry.
- One line per change, under `new` or `fixed`. Write it for the household,
  not the codebase: "The shopping list no longer loses items offline." Not
  task ids, not function names. One sentence, ending in a full stop, no
  emoji.
- Parallel PRs can claim the same version. Whenever you merge `main` into the
  branch and `main` has released since, keep `main`'s entries, put yours
  back on top, renumber it from `main`'s version, re-date it, and bump again.
  The PR's version is settled only when its branch is up to date with
  `main`.

## Commit style

One logical change per commit where practical. Subject line under 70
characters, imperative mood, starting with the issue number (for example
`#47: wrap long ingredient names inside the card`).

## What the owner does, not you

Creating the Supabase project, the Netlify site, the Google OAuth client,
and the Sentry project are owner tasks. Testing on the deploy preview and
merging PRs are owner tasks. If an environment variable you need is missing,
stop and say which one rather than hardcoding a value.
