# #83 — Grocery list: "medium carrots" and "carrots" are one item

|                |                                                                         |
| -------------- | ----------------------------------------------------------------------- |
| **Issue**      | [#83](https://github.com/Milkstraw/Grocery-List/issues/83)              |
| **Spec**       | `PLAN.md` §4.7 (generate the grocery list), §10 (`normalize.ts`)        |
| **Migration**  | `0034` (claimed in `supabase/migrations/CLAIMS.md`)                     |
| **Depends on** | nothing                                                                 |
| **Blocks**     | #76 (liquids), which builds on the same merge code and the same catalog |
| **Status**     | In progress                                                             |

## Context

- **Today:** the grocery list key is `normalizeName(line.name, index)` in
  `mergeIngredients` (`src/lib/ingredients/merge.ts`). It lowercases,
  singularizes, strips leading **prep** words (`PREP_WORDS`) and applies catalog
  aliases (`src/lib/ingredients/normalize.ts`). It does not strip size or
  packaging words, so `medium carrot` and `carrot` are two rows. The parser
  leaves the size in the name (`4 medium carrots` parses to quantity 4, **no
  unit**, name `medium carrots`; likewise `1 small bunch cilantro`,
  `2 large cloves garlic`, `1 jar diced pimento`) and gives the packaging word
  as the unit only when no size word comes first (`1 bunch cilantro` is unit
  `bunch`). `SIZE_WORDS` in `parse.ts` only stops "large" being read as a unit.
- **The catalog learned the split too.** A list item's name is what
  `set_item_placement` (`0015`) writes into `ingredient_catalog`, so entries
  such as `medium carrot` and `small bunch cilantro` exist beside `carrot` and
  `cilantro`, with the aisle and store split between them.
- **Decided (owner, 2026-10-02):** recipes keep their sizes, everywhere a recipe
  shows its lines: "4 medium carrots" stays exactly as written on the recipe
  page, in Cook mode and in the step lists. Locked originals are not re-parsed,
  so there is no bulk re-parse here. Only the grocery list ignores the size when
  matching.
- **Two places `normalizeName` is not the grocery list.** The issue says to
  change `normalizeName`. Two other callers would then lose sizes, against
  decision 1, so it is left alone and the list gets its own function:
  - `RecipeForm.tsx:97` (`normalizeRows`) runs it on every row at save, and the
    recipe page prints the stored `name` (`RecipeDetailPage.tsx:225`). A
    size-stripping `normalizeName` would save `carrot` and show "4 carrot".
  - `stepMatch.ts:256` uses it to find a line's catalog row; it only needs the
    row, so it gains from the new aliases and needs no change.
- **The migration's aliases do the same.** The issue wants the old names kept as
  aliases (`medium carrot` -> `carrot`). `RecipeForm` applies aliases at save, so
  after the migration a newly saved "4 medium carrots" would be stored as
  `carrot` too. Save-time normalization therefore leaves a size- or
  packaging-led name alone (see Implementation notes). The seed already has
  such an alias (`large egg` -> `egg`), which today drops "large" at save; that
  stops too, which is decision 1.
- **Files touched:**
  - `src/lib/ingredients/normalize.ts` — the size and packaging words;
    `normalizeListName`; `hasSizeOrPackaging`. `normalizeName` unchanged.
  - `src/lib/ingredients/merge.ts` — keys on the list name; the packaging word
    becomes the unit of a line that has none.
  - `src/features/recipes/RecipeForm.tsx` — `normalizeRows` leaves size- and
    packaging-led names alone.
  - `src/lib/ingredients/normalize.test.ts`, `merge.test.ts`,
    `listNameSql.test.ts` (new, the SQL word lists match the TypeScript ones);
    `RecipeForm.test.tsx` — tests.
  - `supabase/migrations/0034_merge_size_variant_catalog.sql` — **new.**
  - `supabase/tests/0034_merge_size_variant_catalog.test.sql` — **new.** pgTAP.
  - `e2e/list-sizes.spec.ts` — **new.** The phone flow.
  - `src/features/releases/notes.ts` — one `fixed` line.
  - `supabase/migrations/CLAIMS.md` — the `0034` row goes to `merged`.
- **Files read for reference:** `src/lib/units.ts` (`formatQuantity` pluralizes
  a countable unit: "2 bunches"), `0023_account_approvals.sql` (the seed
  catalog), `src/lib/ingredients/stepMatch.ts`.

## Goal

- One ingredient is one row on the list, whatever size the recipe called it.
- A packaging word is not lost: "1 small bunch cilantro" reads `cilantro · 1
bunch`.
- The catalog stops holding the same ingredient twice, with its aisle and store
  settings on the plain name.
- Nothing on a recipe changes.

## Non-goals

- Changing how recipes store or show their ingredients (decision 1).
- A bulk re-parse of stored recipes (decision 2). The few recipes with broken
  names from before #52 are fixed by hand; #84's "Recipes to check" names them.
- Synonyms such as scallion/green onion (#85 is about step matching; list
  synonyms stay with catalog aliases).
- Rewriting lists already generated; the next generation merges.
- Trailing words: `garlic clove` and `garlic` stay two names. Only leading size
  and packaging words go.

## Acceptance Criteria

- [ ] Given "4 medium carrots" and "2 carrots" on one week, when the list is
      generated, then there is one `carrot` row: 6.
- [ ] Given "1 medium yellow onion" and "1 yellow onion", then one `yellow
onion` row: 2.
- [ ] Given "1 small bunch cilantro", then the list shows `cilantro · 1 bunch`.
      Given another recipe's "1 bunch cilantro", then they merge into `cilantro ·
2 bunches` (the unit pluralizes, as every countable unit does).
- [ ] Given "5 whole cloves" and "½ whole nutmeg", then the list keeps `whole
clove` and `whole nutmeg` (whole is a product, not a size), and they do not
      merge with ground cloves or ground nutmeg.
- [ ] Given the recipe page, Cook mode and the step lists, then they still show
      "4 medium carrots" and "1 small bunch cilantro" exactly as before.
- [ ] Given the item's sources page on the list, then it shows each recipe's
      line as written ("4 medium carrots").
- [ ] Given the catalog after the migration, then `medium carrot`, `medium red
onion`, `medium yellow onion`, `medium zucchini squash`, `small bunch
cilantro`, `small bunch green onion`, `large cloves garlic` and `jar diced
pimento` no longer exist as separate entries. Their aisle and store settings
      live on `carrot`, `red onion`, `yellow onion`, `zucchini squash`,
      `cilantro`, `green onion`, `garlic` and `pimento`, with the old names as
      aliases.
- [ ] Given a household with no such duplicates, then the migration changes
      nothing.
- [ ] Given already-generated lists, then they are not rewritten; the next
      generation merges.
- [ ] Vitest tests cover the normalize rules and the packaging unit. A pgTAP
      test covers the catalog merge (existing plain entry, missing plain entry,
      other households untouched).

Added by this spec (they follow from the decisions above):

- [ ] Given a recipe line "4 medium carrots" saved while the catalog holds
      `carrot` with the alias `medium carrot`, then the saved name is still
      `medium carrot`, and the recipe page reads "4 medium carrot".
- [ ] Given the catalog holds `egg` with the alias `large egg`, then "2 large
      eggs" is saved as `large egg` and the list still shows `egg`.

## Edge Cases

- **null/empty:** a name that is only a size or packaging word ("large",
  "bunch") stays as it is: at least one word is always left. A line with no
  amount adds no part, as before.
- **duplicates/idempotency:** the migration's function can run again and
  changes nothing the second time (no name has leading size words left). Two
  variants of one plain name with no plain entry (`medium carrot` and `small
carrot`): the earlier one is renamed, the other merges into it.
- **concurrency/race:** the migration is one transaction; the unique
  `(household_id, canonical_name)` is what makes a rename onto an existing name
  impossible, so the function looks the target up first.
- **permissions/visibility:** the migration runs as the migration role across
  every household, and the function that does the work is not executable by
  `public`, `anon` or `authenticated`. A household's rows are only ever merged
  among themselves.
- **a line that already has a unit:** keeps it. `1 cup jar pimento` is a cup.
- **a packaged line and the purchase hint:** a unit-less line that names
  packaging is counted in it (`2 large cloves garlic` is 2 cloves), so it gets
  no "buy 1 head" hint, exactly like its unit-ed twin `2 cloves garlic` does
  today. The packaging word is information; a head is not a clove.
- **two packaging words** (`small bunch head`): the first is the unit.
- **an old list edited before it is regenerated:** `set_item_placement` writes a
  catalog row named after the item, so changing the aisle of an old
  "medium carrot" item re-creates that entry. Harmless to new lists (they key on
  `carrot`), and the cause is gone once the list is regenerated. Not changed
  here: it would mean editing a shipped RPC.

## Output / Deliverables

- **API / DB / UI changes:** list generation merges by the plain name and gives
  a unit-less packaged line its packaging word as the unit. One migration, data
  only, plus two functions that are not callable from the app. No UI change; no
  type change.
- **Test checklist:**
  - `normalize.test.ts`: size, packaging and both together; `jar diced pimento`;
    "whole" and "ground" kept; one word left; `extra large`; plurals; the packaging
    word returned; `normalizeName` itself unchanged.
  - `merge.test.ts`: the criteria with carrots, onions, cilantro, `whole`
    cloves and nutmeg; sources keep the line as written; a unit already on the
    line wins; an existing catalog row is found for the plain name.
  - `RecipeForm.test.tsx`: a size-led row keeps its name at save.
  - `listNameSql.test.ts`: every size, packaging and prep word in the
    TypeScript lists is in the migration, so the two cannot drift.
  - `supabase/tests/0034_merge_size_variant_catalog.test.sql`: the word rule on
    its own (sizes, packaging, prep, `of`, variety nouns, lone words); plain
    entry exists (its settings win, old name an alias; one made with defaults
    takes the variant's; one with values keeps them and takes only what it
    lacks), plain entry missing (renamed, settings kept), two variants and no
    plain entry, aliases carried over, names the rule does not touch, another
    household untouched, nothing to do changes nothing, the functions are not
    callable by `authenticated` or `anon`.
  - `e2e/list-sizes.spec.ts` (iPhone 13): two recipes, "4 medium carrots" and
    "2 carrots"; the list has one `carrot` row, 6; its sources page shows both
    lines as written; the recipe still reads "medium".
  - `npm run check:export` is **not run**: it needs a Settings export, and none
    has been shared for this branch.
- **Rollback notes:** reverting the code restores two rows. The migration is not
  reversible by itself (merged rows are gone); the old names are kept as
  aliases, so nothing is lost but the separate settings of the merged entries.
  Those are listed in the PR so they can be re-entered if one mattered.

## Implementation notes

**The word lists.** Size (`LEADING_SIZE_WORDS`): `small`, `medium`, `large`,
`jumbo`, `extra-large`, and the two words `extra large`. Packaging: `bunch`,
`head`, `crown`, `stick`, `block`, `jar`, `can`, `package`, `bag`, `clove`,
matched by their singular form so `cloves` and `bunches` count. The leading
words are stripped while one of them matches and more than one word remains,
in any order; prep words go after, as before. The first packaging word seen is
returned. Two guards, found in review:

- **A size in front of a variety noun stays** (`VARIETY_NOUNS`: `grain`, `curd`,
  `shell`, `flake`, matched by singular): `medium grain rice`, `large curd
  cottage cheese`, `small shells` are different products, not sizes of
  another. A size in front of anything else still goes.
- **The `of` after packaging goes with it:** `small bunch of cilantro` is
  `cilantro`, not `of cilantro`; `can of tomatoes` is `tomato`.

The parser's own `SIZE_WORDS` (what must not be read as a unit) is narrower and
stays; a test holds it inside the list's. Every packaging word has a plural in
`units.ts` (`jar`, `crown` and `block` were missing), so the list reads "2
jars".

**`normalizeListName(name, index)`** returns `{ name, packaging }`. `merge.ts`
keys on `name`, finds the catalog row by it, and uses `line.unit ?? packaging`
as the unit. A source's own `unit` is the line's, not the packaging word: the
sources page shows the line as written.

**Save-time normalization.** `normalizeRows` in `RecipeForm` leaves a name alone
when it starts with a size or packaging word (`hasSizeOrPackaging`), apart from
the prep-and-plural cleanup that `normalizeName` does with an empty alias index.
So aliases that exist to fold a size away on the list do not rewrite what the
recipe says.

**The migration.** `catalog_plain_name(text)` strips leading size and packaging
words, and then prep words, only if at least one size or packaging word was
there (so `chopped walnuts` is untouched). `merge_size_variant_catalog_entries()`
walks every entry whose plain name differs from its own, in household and
creation order: if the household has an entry with the plain name, that entry's
settings win and the variant's name and aliases are added to its aliases and the
variant is deleted. "Win" means wherever the plain entry has a setting: one the
list created with defaults (category still `Other`, no store, no purchase unit)
takes the variant's, so settings someone typed in are not lost; the staple flag
is not filled, since a plain `false` is indistinguishable from "never set".
Otherwise the variant is renamed and keeps everything, with
its old name added as an alias. It is called once at the end of the migration,
which then records its number. Both functions are executable by nobody but the
migration role. Aliases keep their order, with no duplicates and never the name
itself.

**Order of work.** #76 builds on this: it also edits `merge.ts` and reads the
catalog, so it branches after this one is merged.

## Open questions

- None. **Assumptions recorded:** (0) the settings merge fills a blank plain
  entry from the variant rather than discarding the variant outright, which the
  issue's "its settings win" does not say either way; (1) `normalizeName` is left alone and the list
  gets `normalizeListName`, because the alternative breaks decision 1 through
  `RecipeForm`; (2) save-time normalization of size-led names changes for the
  seed's existing `large egg` alias too, which is what decision 1 asks for;
  (3) the plural of a packaging unit follows `withUnit` ("2 bunches"), where the
  issue wrote "2 bunch".
