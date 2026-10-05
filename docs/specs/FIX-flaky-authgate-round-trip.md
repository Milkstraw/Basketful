# FIX — The deep-link round-trip test fails under load

|                   |                                                    |
| ----------------- | -------------------------------------------------- |
| **Phase / tasks** | Fix — no task id; follows P6-05 (chain C, PR #59)  |
| **Spec**          | `docs/specs/P6-session-durability.md` (P6-05)      |
| **Depends on**    | nothing                                            |
| **Blocks**        | nothing; it reddens CI at random                   |
| **Status**        | Done (`a7240bb`, 2026-09-20)                                        |

## Context

- **Today:** `AuthGate.test.tsx` "the deep link survives a round trip that
  lands back on the origin" failed once, on the first full run after chains A,
  B, C and D were merged into `P5-P8`, while five worktree sessions were also
  running on the machine. It has not failed since.

- **What was measured, not guessed:**
  - The failing run reported the test at **1077 ms**. Testing Library's default
    `waitFor` timeout is **1000 ms**. Every other test in the file finishes in
    single- or double-digit milliseconds.
  - 15 consecutive passes running the file alone.
  - 11 consecutive passes of the full 887-test suite.
  - The failure is therefore **not reproducible on demand**, and no root cause
    has been proven.

- **Why this test is the slow one:** it is the only test in the file that
  mounts twice. The first mount renders the sign-in screen and remembers
  `/plan/.../shop`; `cleanup()` tears it down; the second mount resolves a
  session, calls `takeRoute()`, navigates, and renders the shopping screen —
  a react-query household fetch included. Under a loaded machine that chain
  can exceed one second without anything being wrong.

- **The hypothesis this spec acts on:** a `waitFor` timeout under CPU
  contention, not a logic fault. It is consistent with every number above. It
  is not proven, and this spec does not claim it is.

- **Files touched:** `src/features/auth/AuthGate.test.tsx` — that one test.
- **Files read for reference:** `src/features/auth/AuthGate.tsx`,
  `attemptedRoute.ts`, `AuthProvider.tsx`.

## Goal

- The test stops failing for being slow.
- If it ever fails again, the failure says which half broke.

## Non-goals

- Changing `AuthGate`, `AuthProvider` or `attemptedRoute`. No defect has been
  demonstrated in any of them, and editing product code to quiet a test that
  has not been diagnosed is how a real bug gets buried.
- Raising the global `waitFor` timeout for all 887 tests. One test is slow for
  a reason the others are not; if a second one flakes, revisit.
- Retries (`test.retry`). A retry hides the next real failure too.

## Acceptance Criteria

- [x] Given a loaded machine, When the second mount takes longer than one
      second, Then the test still passes.
- [x] Given the remembered route were genuinely wiped, When the test runs,
      Then it still fails — the longer timeout cannot mask it, because the
      text never appears no matter how long it waits.
- [x] Given the first mount failed to remember the route, When the test runs,
      Then it fails on an assertion naming `sessionStorage`, not on a missing
      element, so the two halves are told apart without a rerun.
- [x] Given the suite runs normally, When it passes, Then it is no slower:
      a longer timeout costs nothing on the passing path.

## Edge Cases

- **null/empty:** if `takeRoute()` returns null the new assertion fires first
  and names it.
- **duplicates/idempotency:** unchanged; `takeRoute` still reads and clears.
- **concurrency/race:** the explicit timeout affects only how long this test
  waits, never what it accepts.
- **permissions/visibility:** none.

## Output / Deliverables

- **API / DB / UI changes:** none. One test file.
- **Test checklist:**
  - `npm test` passes.
  - The file passes when run alone, repeatedly.
- **Rollback notes:** revert the one test; nothing depends on it.

## Implementation notes

Give the final `waitFor` an explicit `{ timeout: 5000 }`, and assert between
the two mounts that `sessionStorage` holds the deep link. The assertion is the
more valuable half: it splits "the route was never remembered" from "the route
was remembered and not restored", which is what a once-a-week failure with no
reproduction otherwise costs an hour to work out.

## Open questions

- **Is it really a timeout?** Unproven — observed once in 27 runs. The
  circumstantial case is the 1077 ms duration against a 1000 ms default, on
  the most contended run of the day. **Assumption recorded:** treat it as
  slowness. If it fails again with the new assertion, the failure itself says
  which half broke, and that is the point at which to look at product code.
