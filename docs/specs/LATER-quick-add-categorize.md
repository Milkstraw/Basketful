# LATER — Quick-add picks a category, or asks

|                   |                                                        |
| ----------------- | ------------------------------------------------------ |
| **Phase / tasks** | Backlog, not scheduled                                 |
| **Spec**          | `PLAN.md` §4.7 step 5, §4.8 "Quick-add box"            |
| **Depends on**    | nothing                                                |
| **Blocks**        | nothing                                                |
| **Status**        | Not started (owner note, 2026-09-27)                   |

## Context

- **Today:** quick-add on the shopping list inserts every item with category
  "Other" (`src/features/plans/shopApi.ts`, `useQuickAddItem`). PLAN.md §4.8
  says so explicitly. So typing "Milk" or "Eggs" puts them at the bottom of
  the store tab in Other, and the owner has to scroll down, long-press, and
  recategorize.
- The ingredient catalog already knows these items: plan generation assigns
  categories from `ingredient_catalog` (§4.7 step 5), and names normalize
  through `buildAliasIndex` / `normalizeName` in
  `src/lib/ingredients/normalize.ts`. Quick-add doesn't use either.
- **Owner note:** "the naming and category conventions need to be worked on."
  Beyond quick-add, a manual "Eggs" and a recipe's "large eggs" should end up
  as the same item in the same aisle.
- **Files likely touched:** `shopApi.ts` (quick-add), `ShoppingPage.tsx`
  (`QuickAdd`), a pure category-lookup helper under `src/lib/` with Vitest
  tests, and PLAN.md §4.8.

## Goal

- A quick-added item that the catalog recognizes, after normalization and
  aliases, gets the catalog's category (and store, if the catalog has one).
  "Milk" lands in Dairy & Eggs.
- An item the catalog doesn't recognize doesn't fall silently into Other.
  The add flow lets the owner pick an aisle then and there, with one tap on
  a 48 px chip, and that choice is written back to the catalog so the next
  add is automatic (the same write-back §4.7 step 5 already does).

## Non-goals

- No AI/LLM classification.
- No change to recipe-generated items beyond sharing the lookup.

## Acceptance Criteria

- [ ] Given "Milk" is in the catalog as Dairy & Eggs, when it is
      quick-added, then the row appears in Dairy & Eggs, not Other.
- [ ] Given "Eggs" and a catalog entry "egg", when quick-added, then plural
      and alias normalization find the entry.
- [ ] Given an unknown name, when quick-added, then an aisle picker appears
      before (or right after) the insert. Skipping it still files the item
      under Other.
- [ ] Given a picked aisle, when the same name is quick-added next time, then
      no picker appears.

## Edge Cases

- **null/empty:** blank names are still rejected as today.
- **duplicates/idempotency:** adding a name already on the list: decide
  whether to merge or add a second row (open question).
- **concurrency/race:** the catalog write-back races the other phone's add
  of the same name; the last write wins, same as the long-press sheet.
- **permissions/visibility:** the catalog is household-scoped under RLS.

## Output / Deliverables

- **API / DB / UI changes:** quick-add reads the catalog; UI adds an aisle
  picker. A catalog insert from a new name may need an RPC (multi-table write).
- **Test checklist:** pure lookup tests; `ShoppingPage` quick-add tests for
  known, unknown, and picked-then-known.
- **Rollback notes:** revert to category "Other".

## Implementation notes

The shopping page already loads what it needs for the long-press sheet's
category writes. Check what `listApi.ts` fetches before adding a query.

## Open questions

- Picker before the insert (one extra tap on every unknown) or after it (the
  item appears in Other with an inline "Pick aisle" chip)? The owner asked
  for "the option to categorize it on add"; either reads that way.
- What does "naming conventions" cover beyond this: capitalization of manual
  items, singular vs plural display? Ask the owner before building.
