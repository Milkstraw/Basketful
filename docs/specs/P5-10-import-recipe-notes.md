# P5-10 — Import the recipe card's notes block

|                   |                                                    |
| ----------------- | -------------------------------------------------- |
| **Phase / tasks** | P5 — P5-10                                         |
| **Spec**          | `PLAN.md` §4.4, `docs/TASKS.md` P5-10              |
| **Depends on**    | nothing                                            |
| **Blocks**        | nothing                                            |
| **Status**        | Done                                               |

## Context

A recipe card's notes block is where the cook's actual knowledge lives — the
gluten-free swap, the browning tip, the "breasts dry out, add them for the last
15 minutes" correction. Today an import drops all of it on the floor.

The destination already exists end to end. `recipe_versions.notes` is a column
(`supabase/migrations/0002_recipes.sql:40`), the save RPC writes it
(`versionPayload` at [api.ts:83](src/features/recipes/api.ts:83)),
`RecipeFormInitial` accepts it ([RecipeForm.tsx:43](src/features/recipes/RecipeForm.tsx:43)),
and the form renders a textarea for it
([RecipeForm.tsx:294](src/features/recipes/RecipeForm.tsx:294)). Manual entry
and editing both use it. Only the import path never supplies a value.

The gap is at the two ends: `ExtractedRecipe` has no `notes` field
([extract/types.ts](netlify/functions/lib/extract/types.ts)), so nothing is
extracted, and `ImportRecipePage`'s `initial` object
([ImportRecipePage.tsx:345](src/features/recipes/ImportRecipePage.tsx:345))
has no `notes` key, so nothing would be passed even if it were.

Notes are not in schema.org `Recipe`, so no JSON-LD or microdata tier can
supply them. They only exist in the page's rendered recipe card. WP Recipe
Maker — the plugin behind a large share of food blogs, and two of our eleven
fixtures — puts them in a single `div.wprm-recipe-notes`. Both
`minimalistbaker-wprm.html` and `recipetineats-wprm.html` contain exactly one.

This work came out of reviewing a standalone `recipe.ts` sketch (in
`~/Downloads/recipes/`) that scraped the WPRM card. Its `scrapeWprmNotes` is
the idea worth keeping; its implementation is not — see **Implementation
notes**.

- **Today:** imports populate title, servings, times, ingredients,
  instructions, image, and tag inputs. Notes are silently lost. A reader who
  wants them has to open the source link and copy them by hand.
- **Files touched:**
  - `netlify/functions/lib/extract/wprm.ts` — new. Pure. Finds the card's
    notes block.
  - `netlify/functions/lib/extract/wprm.test.ts` — new. Unit tests.
  - `netlify/functions/lib/extract/types.ts` — `notes: string | null` on
    `ExtractedRecipe`.
  - `netlify/functions/lib/extract/index.ts` — call the new module from
    `extractRecipes`; add `notes: null` to `nothing()`.
  - `netlify/functions/lib/extract/jsonld.ts` — `notes: null` in `toRecipe`.
  - `netlify/functions/lib/extract/heuristic.ts` — `notes: null`.
  - `src/features/recipes/ImportRecipePage.tsx` — pass `notes` into
    `RecipeForm`'s `initial`.
  - `netlify/functions/lib/extract/fixtures.test.ts` — assert notes on the two
    WPRM fixtures.
- **Files read for reference:** `netlify/functions/lib/extract/values.ts`
  (`blockText`, `cleanText`), `netlify/functions/lib/extract/__fixtures__/README.md`.

## Goal

- An import from a WP Recipe Maker page arrives with the card's notes already
  in the notes field, ready to keep or edit before saving.
- The extraction stays pure and stays in `extract/`: HTML in, plain data out,
  no new dependency, no Supabase call.
- Every other page keeps working exactly as it does today, with `notes: null`.

## Non-goals

- **Scraping card ingredients.** The same sketch replaces JSON-LD ingredients
  with scraped `li.wprm-recipe-ingredient` rows when it finds three or more.
  Measured against our fixtures this is a downgrade, not an upgrade — see
  **Open questions**. Explicitly out of scope here.
- **Other card plugins.** Tasty Recipes (`pinchofyum-tasty.html`) and Jetpack
  (`smittenkitchen.html`) have their own notes markup. WPRM first; the module
  takes a second plugin when a second one is asked for, not before.
- **Nutrition, ratings, author, video, cost.** Nutrition is a `docs/TASKS.md`
  "Later (do not build)" item. The others have no destination field and no
  asked-for use.
- **Reaching sites we currently cannot fetch.** Food Network answers 403 from
  Akamai bot protection (`foodnetwork-403.html`). Nothing in this task changes
  that, and nothing in this task should be described as changing it.
- **Re-import backfill.** An already-saved recipe does not gain notes
  retroactively. Re-importing it through the normal flow picks them up.

## Acceptance Criteria

- [x] Given a WP Recipe Maker page with a `div.wprm-recipe-notes` block, when
      it is imported, then `ExtractedRecipe.notes` holds that block's text with
      paragraph breaks preserved as newlines and HTML tags removed.
- [x] Given that notes block contains nested elements (`<div>`, `<p>`,
      `<span>`, `<strong>`, `<ul>`), when it is extracted, then the **whole**
      block is captured, not the portion before the first closing tag.
      `recipetineats-wprm.html`'s block is 4,575 characters; a result near 359
      means the nesting was mishandled.
- [x] Given an imported recipe with notes, when the import preview renders,
      then the form's notes textarea is prefilled with them and the reader can
      edit or clear them before saving.
- [x] Given a page with no WPRM card — `allrecipes.html`, `seriouseats.html`,
      `bonappetit.html`, `simplyrecipes.html`, `kingarthurbaking.html`,
      `nytcooking.html`, `smittenkitchen.html`, `pinchofyum-tasty.html` — when
      it is imported, then `notes` is `null` and every other extracted field is
      byte-for-byte what it is today.
- [x] Given a page with several recipes and several WPRM cards, when it is
      imported, then no recipe receives another card's notes: either each
      recipe gets the notes from its own card container, or all of them get
      `null`.
- [x] Given a notes block holding only whitespace or a single stray character,
      when it is extracted, then `notes` is `null` rather than an empty or
      junk string.

## Edge Cases

- **null/empty:** no card, no notes div, or a whitespace-only notes div — all
  yield `null`. The threshold is "no meaningful text", not a character count
  borrowed from elsewhere.
- **duplicates/idempotency:** extraction is pure, so the same HTML always gives
  the same notes. Re-importing overwrites the original version's notes along
  with the rest of the original; the household's own version is untouched, as
  today.
- **concurrency/race:** none. No I/O, no shared state.
- **permissions/visibility:** none new. Notes ride the existing
  `recipe_versions` row and its RLS.
- **Untrusted input:** the notes text comes from a stranger's web page and is
  rendered into a React textarea, which escapes it. Store the extracted text,
  never markup. Do not add `dangerouslySetInnerHTML` anywhere on this path.
- **Length:** a notes block can run to several thousand characters. The column
  is `text`, so there is no storage limit; do not invent a truncation the spec
  did not ask for.

## Output / Deliverables

- **API / DB / UI changes:**
  - DB: none. No migration.
  - API: `ExtractedRecipe` gains `notes: string | null`. The `import-recipe`
    response shape changes additively; the client already tolerates unknown
    fields, and `importApi.ts` imports the type directly so it updates with it.
  - UI: the import preview's notes textarea arrives prefilled on WPRM pages.
    No new control, no new copy.
- **Test checklist:**
  - `wprm.test.ts`: notes found; nested markup captured whole; no card →
    `null`; whitespace-only → `null`; several cards → no cross-contamination.
  - `fixtures.test.ts`: `minimalistbaker-wprm.html` and
    `recipetineats-wprm.html` produce notes containing a known phrase from
    each; the eight non-WPRM fixtures produce `null`.
  - `ImportRecipePage.test.tsx`: a mocked import carrying notes prefills the
    textarea and saves them.
  - `npm run lint && npm run typecheck && npm test` all green before push.
- **Rollback notes:** self-contained. Reverting the commit removes the field
  and the module; no migration to undo, and rows already saved with notes stay
  valid because the column predates this work.

## Implementation notes

**Use cheerio, not a regex.** The sketch's
`html.match(/<div class="wprm-recipe-notes">([\s\S]*?)<\/div>/i)` stops at the
first `</div>` it meets. Run against `recipetineats-wprm.html` it captures 359
characters of a 4,575-character block — 92% of the notes lost, silently, with
the truncation landing mid-sentence. `cheerio/slim` is already a dependency and
already loaded by all three tiers. This is the single trap most likely to be
walked into twice.

**Reuse `blockText`.** `values.ts` already turns an HTML fragment into text
with a line break after each block element, which is exactly the shape notes
need. `extractHeuristic` and `extractMicrodata` both use it. Do not write new
tag-stripping or entity-decoding.

**Load the document once.** `extractRecipes` already calls `load(html)` at
[index.ts:57](netlify/functions/lib/extract/index.ts:57) for `pageImage`. Move
that call above the tier dispatch and pass `$` into the new module rather than
parsing the page a fourth time.

**Scope to the card container, not the page.** Find
`div.wprm-recipe-container` first, then the notes inside it. A page-wide
`$('.wprm-recipe-notes')` on a roundup would attach card 3's notes to recipe 1.
Our extractor explicitly supports multi-recipe pages — `extractJsonLd` returns
every Recipe node it finds and the UI renders a picker for them — so this is a
live failure mode, not a hypothetical. Both current WPRM fixtures have exactly
one container, so the multi-card case needs a hand-built test fixture rather
than a saved page.

**Mapping cards to recipes is the hard part, and it does not have to be
solved.** When the container count and the recipe count are both 1, attach.
Otherwise attach `null` and leave a `ponytail:` comment naming the ceiling.
Getting notes on single-recipe pages is the whole win; a wrong note on a
roundup is worse than no note.

**Order within `extractRecipes`:** notes are an enrichment pass over whatever
the tiers already found, in the same shape as the existing `pageImage`
fallback at [index.ts:59](netlify/functions/lib/extract/index.ts:59) — not a
fourth tier. A page with a WPRM card but no parseable recipe still returns
`confidence: 'none'`; whether it keeps its notes is a judgement call, and
keeping them is the friendlier default since the reader is about to fill the
form in by hand.

**`notes: null` must be added to all four construction sites** — `toRecipe` in
`jsonld.ts` (which microdata also routes through), `extractHeuristic`, and
`nothing()` in `index.ts`. TypeScript will name each one.

## Open questions

- **Does the WPRM card ever hold ingredient amounts the JSON-LD lacks?** The
  `~/Downloads/recipes/budget-bytes-chicken-stew.md` write-up asserts it does
  for budgetbytes.com — gram weights and line costs "not in JSON-LD" — and the
  sketch acts on that by preferring scraped rows.

  Our own fixtures say the opposite. In `minimalistbaker-wprm.html` the card
  and the JSON-LD both carry 15 ingredients; in `recipetineats-wprm.html` both
  carry 19. Worse, the card rows are *dirtier*: `2 &#32; Tbsp &#32; water
  &#32; (or sub oil of choice…)` against the JSON-LD's `2 Tbsp water ((or sub
  oil of choice…))` — and `parse.ts` already handles that doubled-parenthesis
  WPRM shape deliberately
  ([parse.ts:51](src/lib/ingredients/parse.ts:51)), along with dual
  metric/imperial amounts in the reader's system
  ([parse.ts:203](src/lib/ingredients/parse.ts:203)). Swapping in card rows
  would lose parsing we already built.

  So the claim may be true of budgetbytes.com specifically — WPRM's unit and
  "advanced amounts" settings are per-site — but we have no fixture proving it,
  and on the two we do have the change would be a regression.

  **Assumption recorded:** ingredients stay on JSON-LD. Revisit only with a
  saved budgetbytes.com page showing grams in the card and absent from the
  JSON-LD, added to `__fixtures__` with a failing test. Note the fixtures
  README already flags that Windows Defender quarantined that page on download
  as `Trojan:HTML/Phish.RPD!MTB`, so obtaining it is itself a task — and the
  quarantine is a local antivirus false positive on the saved file, not a sign
  the function cannot fetch the site.

- **Should a `confidence: 'none'` result keep notes it found?** Assumption:
  yes. The reader is filling the form in by hand and the notes are the most
  useful thing on the page. Cheap to reverse if it reads wrong in use.
