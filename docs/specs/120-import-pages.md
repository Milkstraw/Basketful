# #120 — Paste text and Upload a PDF get their own pages

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#120](https://github.com/Milkstraw/Grocery-List/issues/120) |
| **Spec**       | `PLAN.md` §4 (import), §7 (Recipes screen) |
| **Migration**  | none                                   |
| **Depends on** | #102 (PDF import, merged in #114)      |
| **Blocks**     | nothing                                |
| **Status**     | Done                                   |

## Context

- **Today:**
  - **Add recipe** (the + on Recipes, `src/features/recipes/LibraryPage.tsx`) offers only **From a link** (`/recipes/import`) and **By hand** (`/recipes/new`).
  - `src/features/recipes/ImportRecipePage.tsx` holds three views in one page, switched with `mode` state:
    - link, heading "From a link";
    - paste, "From pasted text" (#99);
    - PDF, "From a PDF" (#102).
  - The link view has **Paste recipe text** and **Upload a PDF** buttons. The other two views have **Import from a link instead**. A refused link offers **Paste the recipe instead**, which switches to paste with the link as the source link.
  - The empty library (`LibraryBrowser.tsx`) offers **Import from a link** and **Add by hand**.
- **Files touched:**
  - `src/App.tsx`: two new routes.
  - `ImportRecipePage.tsx`: the view comes from the route, not state.
  - `LibraryPage.tsx`: the menu.
  - `LibraryBrowser.tsx`: the empty state.
  - Tests: `ImportRecipePage.test.tsx`, the library tests, and the e2e specs that reach paste or PDF from the link page.
- **Files read for reference:** `NewRecipePage.tsx` (By hand), `src/components/ui/dropdown-menu.tsx` (items are `min-h-12`).

## Goal

- Four ways to add a recipe, each with its own page and its own entry in the Add recipe menu: From a link, Paste text, Upload a PDF, By hand.

## Non-goals

- Changing how text or a PDF is read, how a recipe is extracted, or the preview and Save.
- Opening the app from the share sheet or the Files app (a share target).
- New wording for the existing messages.

## Acceptance Criteria

- [ ] Given the Recipes screen, when the person taps **+**, then the menu lists **From a link**, **Paste text**, **Upload a PDF** and **By hand**, in that order, each with its Lucide icon (`Link2`, `ClipboardPaste`, `FileText`, `PenLine`), and each row at least 48 px tall.
- [ ] Given each menu item, when it is tapped, then it opens its own page:
  - the link page (`/recipes/import`);
  - the paste page (`/recipes/import/paste`, heading "From pasted text", focus in the text box);
  - the PDF page (`/recipes/import/pdf`, heading "From a PDF", with a **Choose a PDF** button);
  - the by-hand form (`/recipes/new`).
- [ ] Given the PDF page, when it opens, then the Files picker does not open by itself, because iOS only opens it from a tap. One tap on **Choose a PDF** opens it.
- [ ] Given the link page, then it no longer shows **Paste recipe text** or **Upload a PDF**. When a site refuses the link, **Paste the recipe instead** opens the paste page with the link already filled in as the source link.
- [ ] Given the paste or PDF page, then **Import from a link instead** goes to the link page, and Back returns to where the person came from (Recipes).
- [ ] Given an empty library, then its empty state offers the same four ways in, in the same order and with the same names.
- [ ] Given a direct visit or a reload on `/recipes/import/paste` or `/recipes/import/pdf`, then that page opens.
- [ ] Tests:
  - the menu's items and their order;
  - each route opening its page;
  - the refused-link flow arriving on the paste page with the link filled in;
  - an `e2e/` test on the iPhone profile that opens **Upload a PDF** from the menu and reaches the preview.

## Edge Cases

- **null/empty:** the paste page opened directly, not from a refused link, starts with an empty source link.
- **duplicates/idempotency:** each page starts fresh. Moving between them keeps nothing from the last: no half-typed text, no chosen PDF, no result. Each route renders its own instance (`key` per mode).
- **concurrency/race:** leaving the PDF page while a PDF is being read stops the read (the existing abort on unmount).
- **permissions/visibility:** unchanged; all three pages sit behind the signed-in shell like `/recipes/import` today.

## Output / Deliverables

- **UI changes:**
  - Two routes: `/recipes/import/paste` and `/recipes/import/pdf`.
  - Two new menu items.
  - The empty state's four buttons.
  - The link page loses two buttons.
- **Test checklist:**
  - `ImportRecipePage.test.tsx`: each route's page; the refused link landing on the paste page with the link; the PDF reader loading only on the PDF page.
  - `LibraryPage` / `LibraryBrowser` tests: the menu and the empty state.
  - `e2e/pdf-import.spec.ts`: reach the PDF page from the menu.
  - `e2e/paste-import.spec.ts`: the refused-link path, which now changes page.
- **Rollback notes:** client only. `/recipes/import` keeps working as the link page.

## Implementation notes

- `ImportRecipePage` takes `mode` as a prop, and each route renders `<ImportRecipePage key={mode} mode={mode} />`. The `mode` and `from` state and `switchMode` go away: a page's results always come from its own mode.
- **Refused link → paste:** `navigate('/recipes/import/paste', { state: { link } })`. The paste page seeds its source link from `location.state`.
- **PDF reader loading:** the PDF page starts loading the reader chunk when it opens, so the first **Choose a PDF** is quick. The link and paste pages never load it. The app's first load never carries it either, except when that first load is the PDF page itself (#102's criterion holds everywhere else).
- **History:** the import pages stand in for one another. "Import from a link instead" and "Paste the recipe instead" replace the current entry, so Back from any import page, or from a recipe saved there, goes to where the person came from (Recipes). "Import from a link instead" stays disabled while a recipe is being read, as before.
- **Release:** a minor (new) entry, since a user notices the new menu items.

## Open questions

- None. The order (after #114) was settled by the owner on #120.
