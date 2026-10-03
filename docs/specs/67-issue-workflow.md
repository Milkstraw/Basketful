# #67 — Issue-per-branch workflow with right-sized specs

|                |                                                              |
| -------------- | ------------------------------------------------------------ |
| **Issue**      | [#67](https://github.com/Milkstraw/Grocery-List/issues/67)   |
| **Spec**       | `CLAUDE.md` (process), `docs/specs/README.md`                |
| **Depends on** | nothing                                                      |
| **Blocks**     | every issue opened after it — they follow the new workflow   |
| **Status**     | Done                                                         |

## Context

- **Today:** Phases 5–8 were merged into `main` in 69b3087, but the process
  files still describe that effort. `CLAUDE.md` ("Before every push") says
  phases 5–8 branch from `P5-P8` and PR back into it; `.claude/commands/build-spec.md`
  builds lettered spec chains off `P5-P8`; `.githooks/pre-push` refuses `main`
  with a message pointing at `P5-P8`. The spec rule in `docs/specs/README.md`
  requires a separate file for every change, however small. GitHub Issues are
  used ad hoc (#47–#49 were fixed in one PR, #50) and the repo has no issue
  forms, PR template, or labels.
- **Why:** The owner wants to work like a dev team — an issue for every bug or
  feature, one branch per issue, and a PR only when the work is ready to test
  on a Netlify deploy preview. Cloud sessions forget everything outside the
  repo, so the process has to live in files every session reads.
- **Files touched:**
  - `CLAUDE.md` — replace the P5-P8 branching section with the workflow.
  - `.claude/commands/build-spec.md` — removed (git history keeps it).
  - `.claude/commands/work-issue.md`, `new-issue.md` — new slash commands.
  - `.github/ISSUE_TEMPLATE/bug.yml`, `feature.yml`, `config.yml` — issue forms.
  - `.github/pull_request_template.md` — PR body.
  - `.githooks/pre-push` — same guard, new message.
  - `docs/specs/README.md`, `docs/specs/TEMPLATE.md` — sizing rule, `Issue` row.
  - `docs/TASKS.md` — header note: frozen as the phase 0–8 record.

## Goal

- Every bug or feature is a GitHub Issue before any code.
- One branch per issue from `main`; a PR only when the work is ready for the
  deploy preview; the owner merges.
- Written acceptance criteria before code, with the size of the change deciding
  whether they live in the issue body or a spec file.

## Non-goals

- No change to app code, CI jobs, or Netlify config.
- No rewrite of existing phase 0–8 specs or of `docs/TASKS.md` entries.
- No label-sync automation; labels are listed in `CLAUDE.md` and created the
  first time they are used.

## Acceptance Criteria

- [x] Given a new session, when it reads `CLAUDE.md`, then it finds the issue
      workflow and no instruction to branch from or PR into `P5-P8`.
- [x] Given someone opens "New issue" on GitHub, then bug and feature forms are
      offered, each with an acceptance-criteria field.
- [x] Given a PR is opened, then its body is pre-filled with `Closes #`, spec
      link, deploy-preview test steps, and checks run.
- [x] `/work-issue <n>` and `/new-issue` exist and defer to `CLAUDE.md`.
- [x] `docs/specs/README.md` and `TEMPLATE.md` state the sizing rule and carry
      an `Issue` row.
- [x] The `pre-push` hook still refuses pushes to `main`, with a message that
      matches the new workflow.
- [x] `npm run lint && npm run typecheck && npm test` pass.

## Edge Cases

- **Cloud sessions assign their own branch** (`claude/...`) and are told to
  push only there. The workflow names `<type>/<issue#>-<slug>` as the
  preferred branch and says: if the session was given a branch, use it and
  put the issue number in commits and the PR.
- **Work reported in chat with no issue:** open one first (`/new-issue`).
- **An issue-sized fix that turns out bigger:** promote it to a spec file
  before writing code, and link it from the issue.
- **Old spec files** keep their task-id names; only new ones use
  `<issue#>-<slug>.md`.

## Output / Deliverables

- **API / DB / UI changes:** none.
- **Test checklist:** lint (prettier checks the `.github` YAML/Markdown),
  typecheck, unit tests; open "New issue" on GitHub after merge and confirm the
  forms render.
- **Rollback notes:** revert the commit; `build-spec.md` returns with it.

## Open questions

- Deploy previews before a PR exist only if Netlify branch deploys are turned
  on. Assumed off: opening the PR is the "ready to test" signal.
