# #<issue> — <short title>

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#<n>](https://github.com/Milkstraw/Grocery-List/issues/<n>) |
| **Spec**       | `PLAN.md` §<n>                         |
| **Migration**  | none, or `00NN` — claimed in `supabase/migrations/CLAIMS.md` |
| **Depends on** | <issue or spec file, or "nothing">     |
| **Blocks**     | <issue or spec file, or "nothing">     |
| **Status**     | Not started                            |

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
