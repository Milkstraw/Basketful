# #102 — Turn an uploaded PDF into a recipe

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#102](https://github.com/Milkstraw/Grocery-List/issues/102) |
| **Spec**       | `PLAN.md` §4.4, §6 (Import), §2 (new dependency) |
| **Migration**  | none                                   |
| **Depends on** | [#99](https://github.com/Milkstraw/Grocery-List/issues/99) (merged): the plain-text reading |
| **Blocks**     | nothing                                |
| **Status**     | Done                                   |

## Context

- **Today:** `/recipes/import` takes a link, or (#99) pasted text that goes to
  `import-recipe` as `{ text, url? }` and is read by
  `netlify/functions/lib/extract/text.ts` (`extractFromText` → the line reader
  `extractPlainText`, which finds the ingredients and method blocks by their
  headings). A recipe that only exists as a PDF has to be retyped through
  **Add by hand**.
- **What a printed PDF looks like to pdf.js** (checked with a Chromium
  "print to PDF" of a recipe page, the same engine as Safari's Print → Save to
  Files): one text item per visual line, in the order the page drew them; list
  numbers ("1.") are part of the line, bullets are not; a step too long for the
  line wraps onto a second item that starts at the text's indent; the print
  header ("10/6/26, 12:17 AM Lentil Soup - Example Site") and footer (the URL
  and "1/3") come **last** on each page, so on a two-page PDF they would land
  in the middle of an ingredient list. The document's title metadata is the
  tab title, site name included ("Lentil Soup - Example Site").
- **Owner decisions (issue comment, 2026-10-03):** add `pdfjs-dist`; the
  20 MB / 30-page limits stand.
- **Files touched:**
  - `src/lib/pdfText.ts` (new, pure) — pdf.js text items per page in, one
    plain text out: lines rebuilt, header and footer lines dropped, wrapped
    lines joined, pages in order. Also the title choice.
  - `src/features/recipes/pdfImport.ts` (new) — the limits, `PdfError` and its
    wording, the checks that need no PDF library (type, size).
  - `src/features/recipes/pdfRead.ts` (new) — reads a PDF with a given pdf.js
    module: page limit, password, text per page, title metadata.
  - `src/features/recipes/pdfReader.ts` (new, lazy chunk) — loads
    `pdfjs-dist`'s legacy build and its worker, then `pdfRead`.
  - `netlify/functions/lib/extract/headings.ts` (new, pure) — the section
    headings, moved out of `text.ts` so the app can use them without the
    HTML extractors.
  - `src/app/queryClient.ts` — a mutation's `meta.reportError` picks the
    errors worth reporting.
  - `vite.config.ts` — serves pdf.js's character maps and standard fonts at
    `/pdfjs/`. `netlify.toml` — a missing `/assets/*` file is a 404.
  - `src/features/recipes/ImportRecipePage.tsx` — **Upload a PDF**, a PDF mode.
  - `src/features/releases/notes.ts`, `package.json` — release 1.3.0.
- **Files read for reference:** `netlify/functions/import-recipe.mts`
  (unchanged: the PDF's text goes to it exactly like a paste),
  `src/features/recipes/importApi.ts` (`importText`), `public/sw.js` (caches
  the shell only, so the lazy chunk is fetched when used, not precached).

## Goal

- A recipe saved as a PDF imports with the same preview, parsing, tags,
  dedupe and snapshot as a paste, without the PDF leaving the phone.

## Non-goals

- OCR of scans or photos. They get "no readable text" and **Add by hand**.
- The recipe photo from inside the PDF. The person can add one later.
- Storing the PDF itself.
- Word, image or other file types.
- Getting a PDF from the share sheet (a later issue).
- Offering **Upload a PDF** inside the "site refused" notice. The button is on
  the import screen, one tap away, and the notice keeps its two choices.

## Acceptance Criteria

- [ ] Given the import screen, when it loads, then there is an **Upload a PDF**
  button at least 48 px tall alongside the URL box and the paste option.
- [ ] Given the person picks a PDF that has a text layer (exported or
  "printed to PDF" from a web page), when it finishes reading, then they see
  the same preview as a paste import, with ingredients parsed, steps listed and
  tags suggested.
- [ ] Given a multi-page PDF, when it is read, then text from every page is
  used in page order, so an ingredient list or method that continues onto
  page 2 comes through whole.
- [ ] Given a PDF with no text layer (a scan or a photo saved as PDF), when it
  is read, then the person sees "This PDF has no readable text. Try Add by
  hand." with **Add by hand** offered. Nothing is saved.
- [ ] Given a PDF whose text has no recognizable recipe, when it is read, then
  the person gets #99's "No recipe was found in that text.", with advice that
  fits a file ("Add it by hand instead.") rather than #99's copying advice, and
  can still choose **Add by hand**. (Wording settled in the owner's review of
  #114.)
- [ ] Given a file that is not a PDF, is password-protected, is over 20 MB, or
  has more than 30 pages, when it is chosen, then the person sees a one-line
  reason and the screen stays usable.
- [ ] Given the preview, when the person saves, then the title defaults to the
  PDF's title metadata, else the first line of text, else the file name, and
  they can edit it before saving.
- [ ] Given an optional source link is entered with the PDF, when the recipe is
  saved, then it dedupes against existing recipes by that link, like #99.
- [ ] The PDF never leaves the device: only the extracted text goes to the
  function, and no outside site is contacted.
- [ ] The PDF reader library is loaded only when the person taps **Upload a
  PDF**, so it doesn't add to the app's first load.
- [ ] Tests: Vitest for the pure text-assembly step (page joining, line reflow)
  using fixture PDFs with a text layer, a scan with no text layer and two
  pages. One Playwright test on the iPhone 13 project that uploads the
  text-layer fixture and reaches the preview.

## Edge Cases

- **null/empty:** a PDF whose pages hold no letters at all (a scan, or only
  page numbers) is "no readable text". A PDF with words but no ingredients
  heading reaches the function and comes back `confidence: 'none'`: "No recipe
  was found in that text." with **Add by hand**, as for a paste.
- **Title metadata:** used first, as the criterion says, with two guards. A
  site name after " - ", " | " or " – " is dropped when the part before it is a
  line of the PDF's text ("Lentil Soup - Example Site" → "Lentil Soup"). A
  title that is a file name ("Microsoft Word - card.docx", "scan.pdf"), a web
  address (a browser's title for a page with none: a real scheme or `www.`, so
  "Note:Soup" is a title) or "Untitled" counts as no title. The title order
  applies to a PDF of one recipe; when its text holds several, each keeps the
  title its text gives.
- **Header and footer lines:** a line in the top or bottom 8% of a page is
  dropped when it is a print timestamp, a bare web address, or a labelled page
  number ("Page 2 of 3"), or when the same line is at the top or bottom of
  another page. Only a line that names its page ("Recipes, page 2") may differ
  in its numbers, so "Step 4" and "Step 7" heading two pages are both kept. A
  bare "2" or "2/3" is a page number only when the same edge (top or foot) has
  one on more than one page, so a "4" under "Serves" at the top of a page
  stays.
- **Reflow:** a line is joined to the one above only when all of these hold:
  - the one above reaches at least three quarters of the page and stops short
    of the column's right edge by less than the next line's first word (so that
    word did not fit); the column's right edge is the widest line, or as far
    from the right as the text starts from the left;
  - they are the same size, the one above has not ended a sentence (".", "!",
    "?") or a label (":"), and the line is not a section heading and does not
    start a new list item or step ("2.", "Step 3", "•");
  - in an ingredient list (after an "Ingredients" heading), where a short line
    is an ingredient of its own, the one above was cut off mid-phrase (a
    comma, "and", "with", "of" and the like) and the line does not start with
    an amount;
  - on one page, the line sits no more than a little over the page's usual
    line gap below (its median, so a loosely spaced page still joins); across
    a page break, the one above is at the foot of a page and the line at the
    top of the next page, never across a blank page.

  A line ending in "-" before a lowercase word joins without a space. Above
  the first heading, a line cut off mid-phrase ("… Zucchini &") joins the next
  however short it is, so a title set on two lines comes through whole.
- **Meal-kit cards (Mealime):** owner's PDF, 2026-10-10, "No recipe was found".
  - **Two columns side by side.** A row of two headings, larger than the
    page's usual text and more than three heading-heights apart ("Find
    cookware" and "Grab ingredients"), starts two columns. They are read the
    left one first, then the right, until a row that crosses the gap or holds
    a heading of its own ("Cook & enjoy"). A wide gap between cells of the
    usual size is a table row ("1 ½ lb" … "chicken breasts") and stays one
    line.
  - **Headings.** "Grab ingredients" opens the ingredients, "Cook & enjoy" the
    method, and "Find cookware" is left out like "Equipment".
  - **Step numbers in the margin.** A lone number set larger than the text
    beside it is written "1." so it reads as a step, not an amount.
  - **Numbered steps.** Once a method numbers its steps, a line without a
    number goes on with the step above. The exception is a line under a step
    that repeats that step's ingredients ("1 tsp salt"): an amount, no full
    stop, and every word from the ingredient list or a unit. It is left out,
    since the list has it. A bare "Step 4" line still starts its own step.
  - **"35 minutes | 4 servings":** the servings count is read after its
    number.
  - Mealime lists some ingredients with no amount ("salt", "butter") and gives
    the amounts in the steps. Those amounts are not added up; that is #75.
- **Rotated pages:** text is placed through pdf.js's viewport, so a page saved
  on its side reads like any other.
- **Not a PDF:** checked by type or `.pdf` name, then by the `%PDF-` header,
  then by pdf.js failing to open it ("damaged").
- **duplicates/idempotency:** dedupe runs on the source link only, as #99.
- **concurrency/race:** picking another PDF while one is being read stops the
  first (its pdf.js document is closed) and discards its result. Leaving PDF
  mode does the same.
- **errors reported:** "damaged" (with what pdf.js threw) and "reader did not
  load" go to the error report, once; the person's own file problems (not a
  PDF, locked, too big, too long, no text) and a read stopped by choosing
  another PDF do not. The app reports every failed mutation itself
  (`src/app/queryClient.ts`); the read's `meta.reportError` says which errors
  are worth it.
- **offline:** the PDF is read on the device, so the read runs with the phone
  offline (`networkMode: 'always'`); only **Get recipe** needs the network.
- **after a new version goes live:** a page open from before it asks for the
  reader chunk of its own build, which is gone. "The PDF reader did not load.
  Reload the app and try again." with **Reload**. `netlify.toml` answers a
  missing `/assets/*` file with a 404 rather than the app's page, which the
  service worker would otherwise keep under the chunk's name.
- **error codes:** every PDF error shows its code (`E14xx`, #115), which a tap
  copies with the app version. "Damaged" is split by the step that failed:
  opening the document, opening a page, reading its text, or putting the text
  together. The codes are listed in `src/lib/errorCodes.ts` and
  `docs/specs/115-error-codes.md`.
- **permissions/visibility:** the text goes through `import-recipe` with the
  same JWT check and the same 2 MB cap as a paste.

## Output / Deliverables

- **API / DB / UI changes:** no API or DB change. `/recipes/import` gains
  **Upload a PDF**; it opens the file picker straight away and switches to a
  PDF mode (heading "From a PDF") with the chosen file's name, **Choose another
  PDF**, **Source link (optional)**, **Get recipe**, and the way back to a
  link or Add by hand. The PDF is read when it is chosen, so its errors show
  then; **Get recipe** sends the text.
- **Test checklist:**
  - `src/lib/pdfText.test.ts` — line building, header/footer dropping, reflow,
    page joining, title choice, on plain item arrays.
  - `src/features/recipes/pdfRead.test.ts` (Node) — the three fixture PDFs
    through real pdf.js: text layer, two pages (an ingredient list across the
    break comes through whole and `extractPlainText` reads it), scan (no text).
    Page limit and password through a stub pdf.js.
  - `src/features/recipes/pdfImport.test.ts` — type and size checks, wording.
  - `src/features/recipes/ImportRecipePage.test.tsx` — PDF mode: the button,
    errors on choosing, preview with the title order, link dedupe, no image,
    nothing found, no text.
  - `e2e/pdf-import.spec.ts` — iPhone 13: upload the text-layer fixture, reach
    the preview.
  - Fixtures: `src/test/pdf/*.pdf`, made by `scripts/make-pdf-fixtures.mjs`
    (Chromium's print to PDF).
- **Rollback notes:** client only; reverting the PR removes the button. Saved
  recipes are ordinary paste imports (`{ text }` snapshot).

## Implementation notes

- Use `pdfjs-dist/legacy/build/pdf.mjs`. The modern build calls
  `Map.prototype.getOrInsertComputed` and `Math.sumPrecise` with no fallback,
  which iPhones before the newest iOS do not have; the legacy build carries
  the polyfills. Both builds are about the same size, and both load only on
  the tap.
- The worker is `pdfjs-dist/legacy/build/pdf.worker.min.mjs?url`, served from
  our own origin, so no outside site is contacted. `isEvalSupported: false`.
- pdf.js needs its character maps for text in fonts with a predefined CMap
  (some word processors, Japanese and Chinese sites), else it reads no text or
  garbage. `pdfjs-dist`'s `cmaps/` and `standard_fonts/` are served from our
  own origin at `/pdfjs/` (a plugin in `vite.config.ts`: from `node_modules`
  in dev, copied into the build otherwise).
- `pdfRead` takes the pdf.js module as an argument so the Node test can pass
  the real library without the browser worker.
- A page's text is read from `page.streamTextContent()` with `getReader()`,
  not `page.getTextContent()`: that one reads the stream with `for await`,
  which iPhone Safari's `ReadableStream` does not support, so every PDF failed
  there with E1413 ("TypeError: undefined is not a function"). The WebKit in
  CI and every other engine tried support it, so only a test that removes it
  (`pdfRead.test.ts`) guards this.
- The tap starts loading the library (`import()` in the click handler) so it
  is usually ready by the time a file is chosen.

## Open questions

- None open. The title guards and the header/footer rule are the builder's
  calls where the issue is silent; both are listed above.
