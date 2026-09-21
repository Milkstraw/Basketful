# <TASK-ID> — <short title>

|                   |                                       |
| ----------------- | ------------------------------------- |
| **Phase / tasks** | <e.g. P5 — P5-07, P5-08>              |
| **Spec**          | `PLAN.md` §<n>, `docs/TASKS.md` <ids> |
| **Depends on**    | <spec file, or "nothing">             |
| **Blocks**        | <spec file, or "nothing">             |
| **Status**        | Not started                           |

## Context

What is true in the codebase today, why this change exists, and the exact
files it touches. Anyone picking this up reads only this section and the
named files — they should not have to re-derive the problem.

- **Today:** ...
- **Files touched:** `path/to/file.ts` — what changes there.
- **Files read for reference:** ...

## Goal

- ...

## Non-goals

- ...

## Acceptance Criteria

- [ ] Given ...
- [ ] When ...
- [ ] Then ...

## Edge Cases

- **null/empty:**
- **duplicates/idempotency:**
- **concurrency/race:**
- **permissions/visibility:**

## Output / Deliverables

- **API / DB / UI changes:**
- **Test checklist:**
- **Rollback notes:**

## Implementation notes

Anything a builder would otherwise get wrong: ordering, existing helpers to
reuse, naming, the shape of a query, a trap already hit once.

## Open questions

- ...  (answer before building, or record the assumption made)
