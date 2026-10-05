---
description: Take one GitHub issue from spec to a PR that is ready for the deploy preview.
argument-hint: <issue number, e.g. 47>
---

Work issue #$1 in `Milkstraw/Grocery-List`, following "How work flows" in
`CLAUDE.md`. That section and the non-negotiables apply in full and are not
repeated here; this is the checklist.

## 1. Understand it

- Read the issue, its comments, and any linked spec.
- **Check for the `ready` label.** Without it, do not build: if the
  acceptance criteria are missing or unclear, draft them in a comment, ask the
  owner to approve and label it `ready`, and stop. If it carries
  `needs-info` or `blocked`, stop and say so.
- If it touches the schema, check no other open `ready` issue has a schema
  branch in progress (see "Parallel work" in `CLAUDE.md`). If one does, stop
  and say which.
- Decide its size (see `docs/specs/README.md`). If the issue has no
  Given/When/Then acceptance criteria, draft them in a comment on the issue
  and stop for the owner's nod. Do not build against criteria you invented.
- If it needs a spec file, write `docs/specs/$1-<slug>.md` from
  `docs/specs/TEMPLATE.md` and link it from the issue.

## 2. Branch

- Confirm the branch with `git branch --show-current`. If this session was
  given a branch, stay on it. Otherwise:
  `git fetch origin main && git switch -c <type>/$1-<slug> origin/main`.
- If the branch already exists with work on it, continue it; merge `main` in
  if it has moved, and renumber the release if `main` has released since
  ("Release notes" in `CLAUDE.md`).

## 3. Build

- Claim the next free migration number before writing SQL: a row in
  `supabase/migrations/CLAIMS.md` and the spec's header table, in the spec's
  commit. Flip the row to `merged` in the commit that adds the file.
  Regenerate `src/types/database.ts` with `npm run db:types`, never by hand.
- Tests for each acceptance criterion as you go. Commit in small steps,
  subjects starting `#$1:`. Push to the branch as you go — no PR yet.
- If a criterion cannot be met as written, or something is ambiguous, ask on
  the issue, add `needs-info`, and stop.
- End every migration with `select public.record_schema_version(NNNN);`, its own
  number; `npm test` fails on one that does not.
- If a user would notice the change, release it in the branch: a new entry in
  `src/features/releases/notes.ts` and the matching version bump ("Release
  notes" in `CLAUDE.md`).

## 4. Gate

```
npm run lint && npm run typecheck && npm test
```

Act on the result, never on a pipe into grep. Run the Playwright smoke test
for the area if one exists and WebKit is installed (see `CLAUDE.md`). Then
`/code-review high` on the diff against `origin/main`; fix what is real.

## 5. Open the PR

Only once step 4 is clean and every criterion is met:

- Open one PR from the branch into `main` using
  `.github/pull_request_template.md`. `Closes #$1` in the body, and the
  version it releases (or none). Each acceptance criterion listed with the
  test file or manual check that covers it. Deploy-preview steps concrete
  enough for the owner to follow on a phone.
- Flip the spec's Status row to Done in the last commit.
- Label the issue `ready-for-preview` and comment the PR link on it.
- Watch the PR: fix CI and review comments until green. Never merge.

## 6. Report

The issue and PR links, what the review found, anything you assumed, and
anything left for the owner to check on the preview.
