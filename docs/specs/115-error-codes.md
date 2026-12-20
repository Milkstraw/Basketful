# #115 — An error code with every error

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#115](https://github.com/Milkstraw/Grocery-List/issues/115) |
| **Spec**       | `PLAN.md` §12 (errors: inline banner with retry; toast for background failures) |
| **Migration**  | none                                   |
| **Depends on** | nothing                                |
| **Blocks**     | nothing                                |
| **Status**     | Done in code: area 14 (PDF import) landed with #114; areas 10–13 and 15–18 on #115's own branch |

## Context

- **Today:** an error is a sentence and nothing else, and several failures
  share one sentence. About 31 `toast.error(...)` calls across 16 files; the
  message helpers `importErrorMessage` (`src/features/recipes/importApi.ts`),
  `saveErrorMessage` (`src/features/recipes/saveErrors.ts`),
  `pdfErrorMessage` (`src/features/recipes/pdfImport.ts`) and
  `adminErrorMessage` (`src/features/admin/adminApi.ts`); inline notices on
  the import screen, Plan, Shop, the recipe pages and Settings; the "Something
  broke" screen (`src/app/ErrorBoundary.tsx`). `reportError`
  (`src/lib/report.ts`) writes a console line, and to Sentry only when
  `VITE_SENTRY_DSN` is set, which deploy previews do not have.
- **Prompted by:** a PDF printed from Chrome on an iPhone showed "That PDF could
  not be read. It may be damaged." in Safari, while the same file reads in Node
  and Chromium. "Damaged" covered every pdf.js failure, so nothing said which
  step failed.
- **Owner decisions (issue comments, 2026-10-06):** the format is `E1402`; the
  copied text keeps the app version; the PDF codes go into PR #114 first.
- **Files touched (area 14, with #114):**
  - `src/lib/errorCodes.ts` (new, pure) — the areas, every code with its
    meaning, and the copied text.
  - `src/components/ErrorCode.tsx` (new) — the code under a message; a tap
    copies it.
  - `src/features/recipes/pdfImport.ts`, `pdfRead.ts` — a `PdfError` carries
    its code; "damaged" is split by the step that failed.
  - `src/features/recipes/ImportRecipePage.tsx` — the PDF notice shows the code.
- **Files touched later (#115's branch):**
  - `src/lib/errorCodes.ts` — areas 10–13 and 15–18. It is the full list;
    this spec keeps only area 14's table.
  - `src/components/toastError.tsx` (new) — every error toast: the message,
    its code under it, and the report under the same code.
  - `src/components/LoadError.tsx` (new) — the "could not be loaded" banner
    with its code and Retry.
  - `importErrorCode` (`importApi.ts`), `saveErrorCode` (`saveErrors.ts`),
    `adminErrorCode` (`adminApi.ts`) — a code per function error string,
    save SQLSTATE and admin refusal.
  - `src/app/queryClient.ts` — a mutation's `meta.errorCode` rides into its
    report. `src/lib/report.ts` — Sentry tags the report with `code`.
  - `ErrorBoundary.tsx`, `DatabaseGate.tsx`, `SchemaBanner.tsx`,
    `AuthGate.tsx` — the whole-screen errors and the schema banner.
  - Every other toast and notice in Plan, Shop, recipes, sign-in and Settings.
  - `src/lib/errorCodesShown.test.ts` (new) — fails on a `toast.error` or
    `role="alert"` without a code.

## Goal

- Whoever sees an error can send a short code that says what went wrong and
  where, and the owner can look it up in one list and find the matching error
  report.

## Non-goals

- Hints under form fields that guide input ("That does not look like a web
  link."). They are not failures.
- New wording for existing messages, beyond the code.
- A "send to the owner" button, email or report form.
- Stack traces or raw error messages on screen in production.
- Help pages per code.

## Acceptance Criteria

- [x] Given any error the app shows (a toast, an inline error notice, a failed
  save, a failed import, the "Something broke" screen), when it appears, then
  it shows a code in the form `E` + four digits (two for the area, two for the
  reason) with it.
- [x] Given the catalog, then every code is unique, has a one-line meaning, and
  follows the format. A test fails on a duplicate, a missing meaning or a
  malformed code.
- [x] Given the same failure, when it happens again on any phone or version,
  then it shows the same code.
- [x] Given one message that can come from different failures, then each
  failure has its own code. At least: each Netlify function error string, each
  save SQLSTATE that `saveErrorMessage` knows, each `PdfError` code, and the
  pdf.js "damaged" case split by the step that failed (opening the document,
  reading a page, reading its text, assembling the text).
- [x] Given a code on screen, when the person taps it, then `CODE · version` is
  copied to the clipboard and "Copied" is confirmed. The tap target is at
  least 48 px. For an unforeseen failure (our fault, not the person's), the
  copy also carries what the error said, one line, at most 300 characters:
  `E1413 · 1.3.0 · FormatError: …`. The screen shows the code only. (Owner,
  2026-10-08: an iPhone showed E1413, and nothing else could say why.)
- [x] Given an error that is reported (`reportError`), then the report carries
  the same code, so a code sent over can be found in the console line and in
  Sentry.
- [x] Given a new `toast.error` or error notice added without a code, then a
  test fails, so codes cannot quietly go missing.
- [x] Given the "Something broke" screen, then it shows a code for render
  errors, and the dev-only cause detail stays as it is.

With #114, the criteria hold for area 14: every PDF error shows its code, the
catalog test covers the codes so far, "damaged" is split by step, the code
copies with the version, and a reported PDF error carries its code.

## Edge Cases

- **null/empty:** an error with no code of its own (an unexpected throw) gets
  its area's "something else" code (`E1499` for a PDF), never no code.
- **duplicates/idempotency:** a code is never reused for a different meaning;
  a retired code stays in the list, marked retired.
- **clipboard refused:** the code stays on screen, readable; "Copy failed"
  replaces "Copied".
- **permissions/visibility:** a code reveals nothing about the household; it
  names a failure, not data.

## Output / Deliverables

- **Areas:** 10 the app itself, 11 signing in and the household, 12 recipes
  (save, edit, photo, tags), 13 importing from a link or pasted text, 14
  importing a PDF, 15 the plan, 16 the shopping list, 17 Settings, 18 the
  admin portal.
- **Area 14 codes (with #114):**

  | Code  | Meaning |
  | ----- | ------- |
  | E1401 | The chosen file is not a PDF. |
  | E1402 | The PDF is locked with a password. |
  | E1403 | The PDF is over 20 MB. |
  | E1404 | The PDF has more than 30 pages. |
  | E1405 | The PDF has no text to read: a scan or a photo. |
  | E1406 | The PDF reader did not load (offline, or a newer version went live). |
  | E1410 | pdf.js says the file is not a valid PDF. |
  | E1411 | pdf.js could not open the PDF, for another reason. |
  | E1412 | pdf.js could not open one of the pages. |
  | E1413 | pdf.js could not read the text of one of the pages. |
  | E1414 | The app could not put the pages' text together. |
  | E1499 | Something else went wrong while reading the PDF. |

- **UI:** "Error code E1413" in small text under the message, a button at
  least 48 px tall; a tap copies `E1413 · 1.3.0` and shows "Copied". For a
  reader fault (E1406, E1410–E1499) the copy adds the error's name and
  message: `E1413 · 1.3.0 · FormatError: …`.
- **Report:** a reported error's message carries its code (`pdf damaged
  E1413`), so the console line and Sentry can be searched for it.
- **Test checklist:** `src/lib/errorCodes.test.ts` (format, areas, meanings,
  every `PdfError` has a code); `pdfRead.test.ts` (the step codes);
  `ImportRecipePage.test.tsx` (the code shown, the copy).
- **Rollback notes:** client only.

## Implementation notes

- The code lives on the error object (`PdfError.errorCode`), set where the
  failure happens, so the step is known; the screen only shows it.
- Copying uses `navigator.clipboard.writeText`, which iOS Safari allows from a
  tap.

## Open questions

- None open. The three in the issue were answered by the owner.
