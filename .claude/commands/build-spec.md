---
description: Build one spec chain from docs/specs/, task by task, with a review and a PR per task.
argument-hint: <chain letter or first spec id, e.g. D or P7-01>
---

Build the chain named by `$1`, working off the `P5-P8` branch.

## The chains

| Chain | Specs, in order                                  |
| ----- | ------------------------------------------------ |
| A     | P5-07 → P5-08/09                                 |
| B     | P5-10                                            |
| C     | P6 (P6-00…P6-05)                                 |
| D     | P7-01/02 → P7-03/04 → P7-05/06                   |
| E     | P8-01/02 → P8-03/04                              |

P7-07 is deliberately deferred. Do not build it.

## Before anything

Read `CLAUDE.md`, then this chain's spec files in `docs/specs/` and the
matching entries in `docs/TASKS.md`. The spec says what done means; `TASKS.md`
says the order. CLAUDE.md's non-negotiables apply in full and are not repeated
here.

Read only this chain's specs. The other chains are being built in parallel by
other sessions — their specs are not your context, and their files are not
yours to touch.

You are most likely already in a worktree checked out on your chain's branch,
named after its first task (`p7-01`, `p5-07`, ...). Confirm with `git branch
--show-current` and `git rev-parse --show-toplevel`. If you are on that branch
already, stay on it — do not branch again. If you are on `P5-P8` itself, run
`git switch -c <chain-first-task-id-lowercase> P5-P8` first. Never commit to
`P5-P8` directly.

One branch for the whole chain. Do not open a branch per task and do not stack
a branch on another chain's branch.

**`main` is out of scope for this whole effort.** Do not branch from it, PR
into it, merge it in, rebase onto it, or push to it. Every branch in phases
5–8 starts at `P5-P8` and ends in a PR back to `P5-P8`. The owner merges
`P5-P8` to `main` once, at the end.

## Per task, in order

1. **Claim what is shared.** If the task adds a migration, take the next free
   number and write it into the spec's header table (`Migration: 0024`) in your
   first commit, before writing the SQL. Regenerate `src/types/database.ts`
   with `npm run db:types` after the migration; never hand-edit it.

2. **Build it.** Pure logic gets its tests before the feature that uses it
   counts as done. If an acceptance criterion cannot be met as written, stop
   and say why — do not quietly reinterpret it. If an environment variable is
   missing, stop and name it rather than hardcoding a value.

3. **Gate.** Run the checks and act on the result, never on a pipe into grep:

   ```
   npm run lint && npm run typecheck && npm test
   ```

   Never skip, disable, or quarantine a failing test to get green.

4. **Review.** Run `/code-review high` on the diff. Fix what is real; for
   anything you judge a false positive, say so in one line in the PR body.

5. **Commit.** One task per commit. Tick the `docs/TASKS.md` box and update the
   spec's Status row in the same commit that finishes the task. Subject under
   70 characters, imperative, naming the task id.

6. **Push, and keep one PR open for the chain.** Push only if step 3 passed —
   inside an `if`, not after a `;`.

   On your **first** task, open the chain's PR as a draft, with the base
   passed explicitly:

   ```
   gh pr create --draft --base P5-P8 --head <your-branch>
   ```

   The repository's default branch is `main`, so a `gh pr create` without
   `--base` opens against `main`. That is wrong for every task in phases 5–8.

   On **every later** task, push to the same branch and add a comment to that
   PR for the task you just finished. Do not open a second PR, and do not
   branch off your own branch to stack one.

   The comment (or the PR body, for task one) lists that task's acceptance
   criteria verbatim, each with the test file or source line that satisfies
   it. A criterion answered with prose instead of a test is the drift this is
   here to catch. Mark the PR ready for review when the last task in the chain
   is done.

Then move to the next task in the chain. Do not start it before the previous
task's push and PR comment are done.

## Conflicts you should expect

Every chain ticks boxes in `docs/TASKS.md` and flips a Status row in
`docs/specs/README.md`. Those conflict on merge and are line-local — take both
sides. Never resolve a `src/types/database.ts` conflict by hand: take either
side, re-run `npm run db:types`, commit the result.

## Finishing

Report: the task ids done, the PR links, what the reviews found, and any
acceptance criterion you could not meet. Note any decision the spec left open
that you had to settle, and what you assumed.
