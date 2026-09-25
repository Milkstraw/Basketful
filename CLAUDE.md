# Basketful — builder notes

You are building Basketful, a private meal-planning and grocery-list web app
for a two-person household. Read this file, then `PLAN.md`, before writing
any code.

## Where things are

- `PLAN.md` is the spec. Section 8 is the build order; section 10 is the
  test plan; section 12 is the design. When the spec and your instinct
  disagree, the spec wins. When the spec is silent, pick the simplest
  option, note it in your final message, and keep going.
- `docs/TASKS.md` is the ordered task list. Work top to bottom. Each task
  names its done condition. Tick the box in the same commit that finishes
  the task.
- `docs/specs/` holds one spec file per piece of work, written before the
  code. `docs/specs/README.md` is the index and `docs/specs/TEMPLATE.md` is
  the shape. The spec says what "done" means for a task; `docs/TASKS.md` says
  what order to do them in.
- `docs/design/reference-dribbble.jpg` is the visual reference and
  `docs/design/mockups/*.dc.html` are the six screen mockups. Section 12 of
  the spec lists the exact colors, type, and component sizes lifted from
  them; use those values, do not re-derive from the image.

## Rules that are not negotiable

- Every implementation, update, and bug fix gets a spec file in `docs/specs/`
  before any code is written. Small change, short spec — but a file, not a
  paragraph in a commit message.
- Schema changes only through `supabase/migrations/*.sql`. Never change the
  schema in the Supabase dashboard. Regenerate `src/types/database.ts` after
  every migration.
- Multi-table writes go through Postgres RPC functions, never client-side
  sequences of inserts.
- Row-level security on every household table. The service-role key is used
  only inside Netlify functions, never shipped to the browser.
- Pure logic (`src/lib/**`, `src/features/tagging/**`,
  `netlify/functions/lib/extract/**`) takes plain data in and returns plain
  data out. No Supabase calls inside it. Every pure module has Vitest tests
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

A `pre-push` hook in `.githooks/` refuses any push to `main`: phases 5-8
branch from `P5-P8` and PR back into `P5-P8`. `npm install` points git at
it; to wire it up by hand, `git config core.hooksPath .githooks`. The hook
guards pushes only, so pass `--base P5-P8` to `gh pr create` yourself.

All three must pass. If a Playwright smoke test exists for the area you
touched, run it against `npm run dev` too.

## Release notes

Users see the version from `package.json` in Settings, and a "What's new"
card after each release (spec `docs/specs/REL-01-05-release-notes.md`). The
notes live in `src/features/releases/notes.ts`.

- A change a user would notice adds one line to the `next` entry at the top
  (create it as `{ version: 'next', date: '', new: [], fixed: [] }` if it is
  not there). Put it under `new` or `fixed`. Refactors, tests, admin-only and
  owner-only changes get no line.
- Write it for the household, not the codebase: "The shopping list no longer
  loses items offline." Not task ids, not function names. One sentence, ending
  in a full stop, no emoji.
- A release to `main` renames `next` to the new version, dates it, and bumps
  `package.json` (a feature bumps the minor number, a fix-only release bumps
  the patch number) in the same commit. `notes.test.ts` fails if the two
  disagree.

## Commit style

One task per commit where practical. Subject line under 70 characters,
imperative mood, naming the task id from `docs/TASKS.md` when there is one
(for example `P1-07: JSON-LD extractor handles @graph and HowToSection`).

## What the owner does, not you

Creating the Supabase project, the Netlify site, the Google OAuth client,
and the Sentry project are owner tasks listed in `docs/TASKS.md` under
P0-00. If an environment variable you need is missing, stop and say which
one rather than hardcoding a value.
