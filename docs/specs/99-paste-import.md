# #99 — Paste the recipe text when a site blocks the link

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#99](https://github.com/Milkstraw/Grocery-List/issues/99) |
| **Spec**       | `PLAN.md` §4.4, §6 (Import)            |
| **Depends on** | nothing                                |
| **Blocks**     | [#102](https://github.com/Milkstraw/Grocery-List/issues/102) (PDF import reuses the plain-text reading) |
| **Status**     | Done                                   |

## Context

- **Today:** `netlify/functions/import-recipe.mts` takes `{ url }`, fetches
  the page with `safeFetch`, and runs `extractRecipes`
  (`netlify/functions/lib/extract/index.ts`): JSON-LD, microdata, then the
  heading heuristic (`heuristic.ts`, which needs an "Ingredients" heading
  followed by a `ul`/`ol` in HTML), else a `confidence: 'none'` result. Some
  sites (juliapacheco.com, budgetbytes.com, favfamilyrecipes.com) answer
  Netlify with 403 in under 50 ms because they block cloud IP ranges. The
  client (`src/features/recipes/ImportRecipePage.tsx`) then shows "The site
  refused the request. Add this recipe by hand." with an **Add by hand**
  button, and the person retypes everything.
- **Owner decision (issue comment):** the paste box is for ordinary text
  copied from the page on a phone. Page source still works when pasted.
- **Files touched:**
  - `netlify/functions/lib/extract/text.ts` (new, pure) — read pasted text:
    HTML or bare JSON-LD goes through `extractRecipes`; plain text goes
    through a line-based reader that finds the ingredients and method blocks.
  - `netlify/functions/import-recipe.mts` — also accepts
    `{ text, url? }`; never fetches in that case.
  - `src/features/recipes/importApi.ts` — `importText()`, `url` nullable in
    `ImportResult`, error wording.
  - `src/features/recipes/api.ts` — `ImportFields.source_url` nullable.
  - `src/features/recipes/ImportRecipePage.tsx` — paste mode.
  - `src/features/releases/notes.ts` — one `new` line.
- **Files read for reference:** `supabase/migrations/0007_save_recipe_tags.sql`
  (`save_recipe` stores `source_url` as given; `is_locked` is
  `source_url is not null`, so a paste with no link saves like a hand-made
  recipe, and one with a link like a link import).

## Goal

- When the link import fails, the person can paste what they copied from the
  page and get the same preview, parsing, tags and snapshot as a link import.

## Non-goals

- Proxying or scraping services to get past the blocks.
- Importing from photos or PDFs (#102 builds PDFs on top of this).
- Fetching the pasted page's image. The paste path contacts no outside site;
  the person can still choose **Use a different image** themselves.
- Splitting pasted text that holds several recipes. The first is used.

## Acceptance Criteria

- [ ] Given the link import fails with "The site refused the request", when
  the error shows, then it offers **Paste the recipe instead** next to
  **Add by hand**, and choosing it opens the paste form with the link filled
  in as the source link.
- [ ] Given the import screen, when it loads, then a **Paste recipe text**
  option is offered under the link form.
- [ ] Given the paste form, when the person pastes the page's text and taps
  **Get recipe**, then they see the same preview as a link import, with
  ingredients parsed (sections kept), steps listed in order without their
  numbers, and tags suggested.
- [ ] Given a paste that contains a recipe's structured data (page source with
  JSON-LD, or the bare JSON-LD), when it is read, then the result is the same
  as importing that page by URL.
- [ ] Given a paste with no recognizable recipe (no ingredients heading and no
  structured data), when it is read, then the person sees "No recipe was found
  in that text." and an **Add by hand** button, and no form.
- [ ] Given a source link is typed in with the paste, when it is saved, then it
  dedupes against existing recipes by that link like a normal import (Open
  existing / Re-import), and is stored as the recipe's source.
- [ ] Given no source link, when it is saved, then the recipe saves with no
  source and is editable like a hand-made one.
- [ ] The paste path calls no outside site: the function never fetches when
  given text, and the preview loads no image.
- [ ] Pasted text over 2 MB is refused with "That text is too long to read."

## Edge Cases

- **null/empty:** empty or whitespace-only text is a 400 from the function and
  the button is disabled in the UI. A source link that is not a web link
  disables **Get recipe** with a hint under the field.
- **duplicates/idempotency:** dedupe only runs when a source link is given.
- **concurrency/race:** none new; one mutation at a time as today.
- **permissions/visibility:** same JWT check as the link import.

## Output / Deliverables

- **API:** `POST /.netlify/functions/import-recipe` with `{ text: string,
  url?: string }` returns `{ url: string | null, recipes }`. `text` over 2 MB:
  413 `{ error: 'text_too_large' }`. No DB change.
- **UI:** a paste mode on `/recipes/import` (heading "From pasted text"),
  a **Recipe text** textarea, an optional **Source link** field.
- **Test checklist:**
  - `netlify/functions/lib/extract/text.test.ts` — plain-text reader, HTML and
    JSON-LD passthrough, nothing-found.
  - `netlify/tests/import-recipe.test.ts` — text body never fetches; size cap;
    bad body.
  - `src/features/recipes/ImportRecipePage.test.tsx` — refused → paste with
    link prefilled; paste → preview → save with/without link; nothing found.
  - `src/features/recipes/importApi.test.ts` — refusal wording.
  - `e2e/paste-import.spec.ts` — iPhone flow from refusal to preview.
- **Rollback notes:** client and function change together; reverting the PR
  restores link-only import. No data written in a new shape: a paste stores
  `{ text }` in `import_snapshot`.

## Implementation notes

- The plain-text reader is a second tier beside `heuristic.ts`, not a change to
  it: copied text has no `ul`/`ol` to find.
- Copied WP Recipe Maker cards carry noise lines ("1x 2x 3x", "US Customary",
  "Print Recipe", "▢" checkboxes) and labels split from values ("Prep Time" /
  "15" / "minutes"). The reader drops the first and joins the second.
- A paste stores `{ text }` (cut to 200 000 characters) as the snapshot, so a
  later parser fix can re-read it.

## Open questions

- None open. Plain copied text was the owner's call (issue comment).
