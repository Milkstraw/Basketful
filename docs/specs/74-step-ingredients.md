# #74 — Show each step's ingredients, with amounts, under the step

|                |                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------- |
| **Issue**      | [#74](https://github.com/Milkstraw/Grocery-List/issues/74)                                   |
| **Spec**       | `PLAN.md` §4.6 (recipe detail), screen 9 (Cook mode)                                         |
| **Depends on** | nothing                                                                                      |
| **Blocks**     | #85 (synonyms), #84 (recipes to check), #90 (export check script, step-matcher part)        |
| **Status**     | Built                                                                                        |

## Context

- **Today:** a recipe's steps are plain text and the amounts live only in the
  Ingredients card. `Steps` in `src/features/recipes/RecipeDetailPage.tsx` renders
  number + text. Cook mode (`CookModePage.tsx`) highlights ingredient names that
  appear **exactly** in the step (`highlightStep` in `cookMode.ts`).
- **Storage, unchanged:** `recipe_versions.instructions` is a `jsonb` array of
  `{ section?, text }` (`Step`, `src/lib/instructions.ts`). Ingredients are
  `recipe_ingredients` rows (`quantity`, `quantity_max`, `unit`, `name`,
  `prep_note`, `raw_text`). Nothing links a step to its ingredients and this
  issue adds no link: the list is worked out when the recipe is shown.
- **Files touched:**
  - `src/lib/ingredients/stepMatch.ts` (new, pure) — the matcher.
  - `src/lib/ingredients/stepMatch.test.ts` (new) — one test per rule below.
  - `src/features/recipes/StepIngredients.tsx` (new) — the muted list and the
    "Also needed" line, shared by the two screens.
  - `src/features/recipes/RecipeDetailPage.tsx`, `CookModePage.tsx` — render it.
  - `netlify/functions/lib/extract/stepIngredients.test.ts` (new) — a reviewed
    snapshot of the lists for every extractor fixture.
- **Files read for reference:** `src/lib/ingredients/normalize.ts` (`singularize`,
  `normalizeName`, `buildAliasIndex`), `src/lib/ingredients/parse.ts`
  (`parseIngredientLine`), `src/lib/units.ts` (`formatAmount`),
  `src/features/settings/catalogApi.ts` (`useCatalog`).
- **Evidence:** the rules come from a prototype run over the household's 25
  recipes (2026-10-02). Every rule below was written because of a real miss or a
  wrong match in them.

## Goal

Under each step, on the recipe page and in Cook mode, a small muted list of the
ingredients that step **uses**, each with its amount (scaled to the chosen
servings) shown **once**, at the first step that uses it. Anything no step uses
or mentions is shown after the last step as **"Also needed:"**. It works for
every recipe, with no per-recipe setup.

## Non-goals

- Splitting an ingredient's amount across the steps that use it ("½ of the
  cilantro" still shows the full amount at the first use).
- Working out what "them", "both", "it" or "the vegetables" refer to.
- Editing per-step ingredients by hand (decision 6).
- Mealime's own per-step lines (#75), re-parsing stored names (#83), the
  import-time unmatched check (#84), synonyms and spellings (#85).
- Changing the shopping list or the Ingredients card.

## Decisions (owner, 2026-10-02)

| #   | Decision                                                                                                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Matching is worked out at display time, more loosely than Cook mode's exact-name highlight.                                                                                                                                                                               |
| D2  | A step lists what it **uses**, not everything it mentions.                                                                                                                                                                                                                |
| D3  | The amount shows at the first step that uses the ingredient; later steps that use it list the name only. If no step uses it but one mentions it, it shows there.                                                                                                          |
| D4  | "Remaining ingredients" (`remaining ingredients`, `the rest of the ingredients`, `all the ingredients`, `everything else`) uses every ingredient no earlier step has used.                                                                                                |
| D5  | Ingredients no step uses or mentions are shown after the last step as **"Also needed:"**, with amounts. No ingredient is ever silently dropped.                                                                                                                           |
| D6  | No hand-editing of matches.                                                                                                                                                                                                                                               |
| D7  | Recipe page and Cook mode both.                                                                                                                                                                                                                                           |
| D8  | Names read the way the recipe card wrote them (`raw_text`'s name part, e.g. "crushed red pepper", not the catalog's "red pepper flakes").                                                                                                                                 |

## Matching rules (M)

Each rule has a test in `stepMatch.test.ts` named `M<n>`.

- **M1 Phrases per ingredient.** The stored `name`, the name as the card wrote it
  (from `raw_text`, without amount or unit), and the catalog's canonical name and
  aliases. Every word is singularized with `singularize`, and the step text is
  singularized the same way ("carrots" → carrot).
- **M2 Describing words are dropped** before matching: size, grade, packaging and
  prep words (small, medium, bunch, natural, virgin, boneless, skinless, fresh,
  whole, shredded, crumbled, pitted, cooked, …). `natural peanut butter` →
  "peanut butter"; `medium zucchini squash` → "zucchini squash". Numbers and
  amounts left in broken names (`to 1/4 tsp. cayenne pepper`) are dropped too.
- **M3 Any run of words from the name can match**, longest first, and matched
  words are used up, so "egg yolk" beats "egg" and "crushed red pepper" beats
  "pepper".
- **M4 Generic words never match alone:** root, breast, thigh, clove, juice,
  piece, … So `chicken breast` matches "chicken", but "juice" matches nothing.
  The exception is a name that is all generic words (`whole cloves` → "cloves").
- **M5 Words that are never an ingredient on their own:** filler (to, of, and, or,
  the, each, choice, taste), colours (red, white, green, brown, black, golden),
  textures and styles (sweet, hot, sharp, toasted, crispy, baby, italian, greek),
  plus **table, sea, kosher, grain, sauce, vegetable**. Each was a real wrong
  match: "oven **to** 180C" → cayenne; "from **red** to brown" → onion; "golden
  **brown**" → brown sugar; "on the **table**" → salt (alias "table salt");
  "special **sauce**" → Worcestershire; "and **vegetables**" → vegetable oil.
- **M6 Shared words.** A word several ingredients share is ambiguous. It goes to
  the one ingredient whose **whole** name it is ("butter" beside "peanut butter";
  "chicken" → chicken breast over chicken broth, a name's whole being what is left
  once generic words are taken out). Otherwise it goes to the **one** candidate
  the recipe never names outright in another step, **and only if the word is that
  ingredient's main noun**: "oil" → coconut oil when sesame oil is named in
  another step; "olives" → Kalamata olives when olive oil is named elsewhere; but
  "taco" never → taco sauce. Bare "pepper" falls back to black pepper.
- **M7 "Spices" / "seasonings"** in a step take every ingredient whose catalog
  category is Spices and that no step names. ("Add broth, vinegar, sugar, and
  spices" → chili powder, garlic powder, paprika.)
- **M7a Kitchen shorthand:** a built-in `mayo` → mayonnaise. Everything else comes
  from catalog aliases, which the owner can edit.
- **M8 Amounts** show at one step only (D3). This replaces the prototype's "no
  amounts for ingredients that match several steps": the acceptance criteria
  (step 4 shows `1 ½ lb chicken breasts`, step 5 names it only) and the second
  prototype comment ("3 of 297 amounts land later than the first mention") both
  need the first use to carry the amount.

## Uses vs points at (U)

Each rule has a test named `U<n>`. Whether a step **uses** an ingredient (listed)
or only **points at** it (not listed).

- **U1 Clause by clause.** Sentences split on `. ; ! ?`. In a sentence that opens
  with _once, when, while, after, before, until, as, if_, everything up to the
  first comma only points ("**Once the chicken has been removed**, add more
  coconut oil").
- **U2 Scan back from the name** to the nearest instruction verb (add, stir, mix,
  whisk, combine, toss, season, top, place, peel, mince, cut, juice, …). The name
  is **used** unless a pointer word sits between them: _with, of, to, into, in,
  over, onto, on, from, until, once, when, while, after, before, for, under,
  around, beside, between_. Only the pointer nearest the name counts.
- **U3 Except:**
  - a **particle right after the verb**: "stir **in**", "mix **in**", "measure
    **out**";
  - **"with" after a with-verb** (season, drizzle, sprinkle, top, rub, coat,
    brush, dust, garnish, toss, serve, fill, stuff, spread, finish): "season
    **with** salt", "coat the dish **with** oil";
  - **"along with" / "together with"** read as "and";
  - **a part, not a pointer:** "of" after an amount or a part word ("½ **of** the
    cilantro", "1 cup **of** cheddar", "the ends **of** the celery", "a thin layer
    **of** oil").
- **U4 Bracketed asides** are skipped when scanning ("(save the rest for
  garnishing)"). A name **inside** brackets only points ("(Skip the arugula if it
  came pre-washed)").
- **U5 Verbs are commands.** "-ed" forms never count ("the **shredded** chicken",
  "**toasted** buns", "**minced** garlic"). "-ing" forms count only right after
  _by, and, or, then_, a comma or a bracket ("by **whisking** together", ",
  **stirring**"), never as describers ("**baking** dish", "**cutting** board").
- **U6 Verbs that are also nouns** (juice, zest, top, seed, core, pit, dice, peel,
  slice, layer, heat, spread, cut, …) count only at the start of a clause, after
  _and / or / then / by / to_, after punctuation, after an "-ly" word or a cut size
  ("**thinly** slice", "small **dice**"). "lemon **juice**" and "over **top**" are
  nouns.
- **U7 No verb before the name and no pointer:** it counts as used.
- **U8 An ingredient that is both used and pointed at in one step** counts as used.

## Acceptance Criteria

Each is a Vitest test unless it names a manual check.

- [ ] Given the Thai salad, then step 1 lists `2 cloves garlic`, `2 pieces ginger
      root`, `1 lime`, `crushed red pepper`, `4 tbsp natural peanut butter` and `2
      tbsp soy sauce`. — `stepMatch.test.ts` "Thai salad"
- [ ] Given the Thai salad, then step 4 lists `1 ½ lb chicken breasts`, black pepper
      and salt; step 5 lists chicken breasts by name only; step 6 ("Once the
      chicken has been removed, add more coconut oil…") does **not** list the
      chicken. — "Thai salad"
- [ ] Given "To the bowl with the shallot, add ground beef, salt, and pepper", then
      ground beef, salt and pepper are listed and the shallot is not. — U2
- [ ] Given "Add mayonnaise to the lemon juice and garlic", then only mayonnaise is
      listed. — U2, M4
- [ ] Given "½ of the cilantro", "1 cup of cheddar", "the ends of the celery" or "a
      thin layer of oil", then the ingredient counts as used. — U3
- [ ] Given "Place chicken in a bowl along with oil, Worcestershire, and spices",
      then the oil, Worcestershire and the spices are listed. — U3, M7
- [ ] Given Chicken Spaghetti's step 2 ("…combine with remaining ingredients except
      additional 1 cup sharp cheddar"), then every ingredient steps 1 and 2 have not
      otherwise used is listed under step 2, with its amount. — D4
- [ ] Given an ingredient no step uses or mentions (nutmeg in the vegan linguine;
      salt in beef & broccoli), then it appears after the last step under **"Also
      needed:"** with its amount; given every ingredient is used, no "Also needed"
      line is shown. — `stepMatch.test.ts` D5; `StepIngredients.test.tsx`
- [ ] Given a recipe with no steps (Pizza), then no step lists and no "Also needed"
      line are shown; the Ingredients card is unchanged. — D5
- [ ] Given an ingredient's amount, then it is scaled to the chosen servings,
      exactly as the Ingredients card does (4 → 2 halves it). —
      `StepIngredients.test.tsx`
- [ ] Given a step that uses no ingredient ("Preheat the oven to 400°F"), then no
      list is shown under it. — `StepIngredients.test.tsx`
- [ ] Given an ingredient with no amount (`salt`), then it is listed by name alone,
      never as "0" or "null". — `StepIngredients.test.tsx`
- [ ] Given Cook mode, when a step is shown, then the same list appears under it,
      and the "Also needed" line shows on the last step. — `CookModePage` test
- [ ] Given every fixture in `netlify/functions/lib/extract/__fixtures__/`, then a
      committed test records the lists per fixture and a reviewed snapshot guards
      them. — `stepIngredients.test.ts`
- [ ] Given the household's 25 recipes, when the matcher is run over them, then
      305 of 320 ingredients are under a step and the rest under "Also needed".
      **Manual check, not committed (household data):** run through
      `npm run check:export` (#90) before the PR; the PR lists any difference as
      counts and recipe titles only.
- [ ] Matching lives in a pure module under `src/lib/` with one Vitest test per
      rule above. — `stepMatch.test.ts`

## Edge Cases

- **No steps:** nothing is listed, and no "Also needed" line (there is nothing to
  match against).
- **Two rows with the same name** (a name in two sections): a step that uses the
  name lists both, each with its own amount.
- **Broken stored names** (`tomatoes (`, `each garlic powder`): the label is the
  name re-read from `raw_text` with today's parser; matching ignores amounts left
  in the name. Fixing the stored names is #83.
- **Catalog not loaded** (offline, error): matching runs on the recipe's own names
  alone; the "Spices" rule (M7) finds nothing.
- **Curated recipes** (no household): the viewer's household catalog is used.

## Output / Deliverables

- **API / DB / UI changes:** none to the database. Two screens render the list.
- **Test checklist:** the tests named above; `npm run lint && npm run typecheck &&
npm test`; the 25-recipe check; a phone-width look at both screens on the preview.
- **Rollback notes:** the change is display-only. Reverting the two screens
  removes it.

## Implementation notes

- The list is in the order of the ingredient card, as Mealime's is (the acceptance
  criteria list them that way). Both screens format the amount with `formatAmount`
  and the same multiplier as the Ingredients card.
- "Named outright" (M6) means the ingredient's whole name, or two or more of its
  words, appears in another step.
- The label comes from `raw_text` through `parseIngredientLine`; the stored name is
  the fallback.

## Open questions

- **Prototype rule 8 vs decision 3.** The first prototype comment says "no amounts
  for ingredients that match several steps, unchanged"; decision 3 and the
  acceptance criteria say the amount shows at the first step. Assumption made,
  and written under M8: **decision 3 wins.** Say so on the issue if the other was
  meant.
