# #84 — Flag recipes whose ingredients the steps never mention

|                |                                                                                    |
| -------------- | ---------------------------------------------------------------------------------- |
| **Issue**      | [#84](https://github.com/Milkstraw/Grocery-List/issues/84)                         |
| **Spec**       | `PLAN.md` §4.3 (import preview), §7 (Settings)                                     |
| **Depends on** | #74 (the step matcher, `docs/specs/74-step-ingredients.md`)                        |
| **Blocks**     | nothing                                                                            |
| **Status**     | Built                                                                              |

## Context

- **Today:** when an import goes wrong nothing says so until you are cooking.
  "Old School Beef Taco" was imported with names like `tomatoes (` and `each garlic
  powder` and nobody noticed. The recipe form (`RecipeForm.tsx`, used by import, new
  and edit) shows the parsed ingredients in `IngredientPreview.tsx` and says nothing
  about them. Settings has no list of recipes that need attention.
- **What #74 gives us:** `matchStepIngredients` (`src/lib/ingredients/stepMatch.ts`)
  already says which ingredients no step uses or mentions (`alsoNeeded`). This issue
  only reads that result.
- **Files touched:**
  - `src/lib/ingredients/recipeCheck.ts` (new, pure) — broken-name patterns, the note
    text, the per-recipe check.
  - `src/lib/ingredients/recipeCheck.test.ts` (new).
  - `src/features/recipes/RecipeForm.tsx` — the note under the preview.
  - `src/features/settings/RecipesToCheckSection.tsx` (new), `recipesToCheckApi.ts`
    (new), `src/app/pages.tsx` — the Settings list.
- **Files read for reference:** `src/features/settings/CatalogSection.tsx` (a closed
  section that loads when opened), `src/features/recipes/versions.ts` (`pickVersion`).

## Goal

- **At import** (the preview in the recipe form): say which ingredients no step uses
  or mentions, and which names look broken, so they can be fixed before saving.
- **For recipes already saved:** a **Recipes to check** list in Settings that names
  each recipe with unmatched or broken ingredients and links to its edit screen.

## Non-goals

- Fixing names automatically. That is #83's re-parse.
- Hand-assigning ingredients to steps (deferred in #74).
- Blocking the save. The note is advice only.

## Definitions

- **Unmatched:** an ingredient no step uses or mentions (#74's "Also needed"). A
  recipe with **no steps** has none: there is nothing to match against.
- **Broken name:** a stored name carrying parser leftovers: an unmatched `(` or `)`,
  a leading `/`, a leading `each `, a leading `other:`, or a leading `to ` followed by
  an amount. (`almond meal/flour` and `cream of mushroom soup (condensed)` are not
  broken.)
- **The note's text,** for the form:
  - two or more unmatched: `3 ingredients aren't in any step: tomatoes (, each garlic
powder, sour cream. Check their names before saving.`
  - any broken name, whatever the count: `Looks broken: tomatoes (, each garlic
powder. Fix the name before saving.`
- **Recipes to check** lists a recipe with two or more unmatched ingredients **or** any
  broken name, taking the version the recipe opens on (the viewer's own version, else
  the household's, else the original). Archived recipes and curated Basketful
  recipes are left out.

## Acceptance Criteria

- [ ] Given an import whose parsed ingredients include two or more that no step uses
      or mentions, then the preview shows a short note naming them. Given one or none,
      then no note is shown. — `recipeCheck.test.ts` (thresholds),
      `RecipeForm.test.tsx`
- [ ] Given any ingredient name with parser leftovers (`tomatoes (`, `each garlic
powder`, `/ 1 lb beef (`), then the preview names it as "looks broken", whatever
      the count. — `recipeCheck.test.ts` (patterns), `RecipeForm.test.tsx`
- [ ] Given the note, when an ingredient line is edited in the preview, then the note
      updates. — `RecipeForm.test.tsx`
- [ ] Given a recipe with no steps, then no "not in any step" note is shown. Broken
      names are still flagged. — `recipeCheck.test.ts`, `RecipeForm.test.tsx`
- [ ] Given Settings, then **Recipes to check** lists each household recipe with two
      or more unmatched ingredients or any broken name, with the counts, linking to its
      edit screen. Given none, then the section reads "Nothing to check." —
      `RecipesToCheckSection.test.tsx`
- [ ] Given the household's export, then Recipes to check lists Old School Beef Taco,
      Chicken Spaghetti and Caramelized Pumpkin Spice Syrup (broken names) until #83
      is applied, and nothing for the Mealime recipes. **Manual check, not committed:**
      run through `npm run check:export` (#90), which reports the same list.
- [ ] Given a recipe in Recipes to check whose broken names are in a locked original,
      then its row says "Imported before a parser fix: edit and save as your version,
      or re-import it." — `RecipesToCheckSection.test.tsx`
- [ ] Tests cover the note thresholds, the broken-name patterns, and the Settings list.

## Edge Cases

- **A single unmatched ingredient** (`salt` the steps never mention) is normal: no
  note.
- **Broken and unmatched at once:** the name is in both sentences; the second is the
  one that says it looks broken.
- **A recipe the household cannot open for editing** (curated): not listed.
- **No catalog yet** (loading): the check runs on the recipe's own names; the Settings
  list waits for the catalog so a Spices rule does not change its answer.

## Output / Deliverables

- **API / DB / UI changes:** none to the database. One note in the recipe form, one
  closed section in Settings that loads when opened.
- **Test checklist:** the tests named above; `npm run lint && npm run typecheck &&
npm test`; the household export through `npm run check:export`.
- **Rollback notes:** display-only; removing the two components removes it.

## Implementation notes

- The Settings query reads each recipe's versions with their ingredients in one
  request (`recipes` → `recipe_versions` → `recipe_ingredients`), RLS-limited to the
  household. Archived and curated (`household_id` null) recipes are filtered out.
- The version a recipe opens on is `pickVersion` with the viewer's id and no saved
  preference (the preference is per recipe and not worth a query per recipe).
- "Locked original" is `kind = 'original'` and `is_locked`, the state of an import.

## Open questions

- None. Assumption: the note appears wherever the recipe form shows the preview
  (import, new, edit), since it is the same component.
