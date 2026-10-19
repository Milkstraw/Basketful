Closes #

## What changed

<!-- Two or three sentences. What the owner will notice, then how it works. -->

**Spec:** <!-- the issue body, or docs/specs/<issue#>-<slug>.md -->

**Release:** <!-- the version this PR ships, as in src/features/releases/notes.ts, or "none" if a user would not notice the change -->

## Acceptance criteria

<!-- Each criterion from the spec, verbatim, with the test or manual check that covers it. -->

- [ ] Given ..., when ..., then ... — `path/to/test.ts`

## Test on the deploy preview

<!-- Steps the owner can follow on a phone. Include the URL path and any data to set up first. -->

1.

## Checks run

- [ ] `npm run lint && npm run typecheck && npm test`
- [ ] Playwright smoke test for the area (if one exists)
- [ ] `/code-review` on the diff — findings fixed, false positives noted below
- [ ] Migration added: `supabase/migrations/____.sql` and `src/types/database.ts` regenerated (or: no schema change)

## Notes for the reviewer

<!-- Anything assumed, deferred, or worth a second look. -->
