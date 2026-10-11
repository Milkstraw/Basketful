# #73 — Quick-add picks a category, or asks

|                |                                                                           |
| -------------- | ------------------------------------------------------------------------- |
| **Issue**      | [#73](https://github.com/Milkstraw/Grocery-List/issues/73)                |
| **Spec**       | `PLAN.md` §4.7 step 5 (catalog write-back), §4.8 (quick-add, long-press)  |
| **Migration**  | `0038` (claimed in `supabase/migrations/CLAIMS.md`)                       |
| **Depends on** | nothing                                                                   |
| **Blocks**     | nothing                                                                   |
| **Status**     | In progress                                                               |

Replaces the owner note `LATER-quick-add-categorize.md`; the owner's answers
are on the issue (2026-10-11).

## Context

- **Today:** quick-add calls `quick_add_item` (last replaced in
  `supabase/migrations/0037_list_notifications.sql:105`), which inserts a
  manual row with the name as typed and category `'Other'`. A name already on
  the list gets a second row. Nothing reads the catalog.
- The catalog (`ingredient_catalog`: `canonical_name`, `aliases`, `category`,
  `store_id`) is what plan generation files recipe items by.
  `normalizeListName` (`src/lib/ingredients/normalize.ts`) turns any name into
  the key the list merges on: lowercase, size and packaging words dropped,
  singular, aliases mapped to their canonical name.
- The long-press sheet's category and store pickers call `set_item_placement`
  (`0035_liquid_fl_oz.sql:566`). It updates the row and upserts the catalog
  entry under `canonical_name = the item's name as shown`, so a manual
  "Tomatoes" becomes a catalog entry "Tomatoes" rather than "tomato".
- **Files touched:**
  - `supabase/migrations/0038_quick_add_categorize.sql` — **new.**
    `quick_add_item` gains `p_category` (default `'Other'`) and
    `p_merge_item_id` (default null). `set_item_placement` gains
    `p_catalog_name` (default null: the item's name, as today).
  - `supabase/tests/0038_quick_add_categorize.test.sql` — **new.** pgTAP.
  - `src/types/database.ts` — regenerated.
  - `src/lib/ingredients/normalize.ts` — `typedNameKey`, the key for a typed
    name. Tests in `normalize.test.ts`.
  - `src/features/plans/shop.ts` — pure helpers: `sentenceCase`,
    `quickAddPlacement`, `needsAisle`. Tests in `shop.test.ts`.
  - `src/features/plans/shopApi.ts` — `useCatalogPlacement` (the catalog
    rows the page needs), `useQuickAddItem` and `useSetItemPlacement` pass
    the new arguments.
  - `src/features/plans/ShoppingPage.tsx` — `QuickAdd` works out the
    placement before calling the RPC; `ItemRow` shows a "Pick aisle" chip;
    a small aisle sheet; the long-press sheet passes the catalog key.
  - `src/features/plans/ShoppingPage.test.tsx` — tests. The sheet chips go
    from 44 to 48 px (the store tap-target rule).
  - `e2e/quick-add-empty-week.spec.ts` — expects the sentence-cased names.
  - `PLAN.md` §4.8 — the quick-add line.
  - `src/features/releases/notes.ts`, `package.json` — release.

## Goal

- A quick-added item the catalog knows lands in the catalog's aisle.
- An unknown item lands in Other straight away with a "Pick aisle" chip. One
  aisle tap files it and teaches the catalog, so the next add is automatic.
- Quick-added names are sentence-cased; plurals stay as typed.
- Adding a name already on the store's list merges into that row.

## Non-goals

- The catalog's **store** for a quick-added item. The item always goes to the
  tab it was typed on (owner, 2026-10-11): the catalog's store is whichever
  tab the item was last re-filed on, and following it would move the item
  off the screen. Recipe items keep using the catalog store as today.
- A built-in fallback list of aisles (the USDA FoodData Central suggestion on
  the issue). A separate issue if wanted.
- AI or LLM classification. Any change to recipe-generated items beyond
  sharing the lookup.
- Changing the category picker inside the long-press sheet.

## Acceptance Criteria

- [ ] Given "milk" is in the catalog as Dairy & Eggs, when "Milk" is
      quick-added, then the row appears in Dairy & Eggs, not Other.
- [ ] Given a catalog entry "egg", when "Eggs" is quick-added, then plural and
      alias normalization find the entry.
- [ ] Given an unknown name, when it is quick-added, then the row appears in
      Other straight away with a "Pick aisle" chip at least 48 px tall.
      Tapping it opens the aisles as 48 px chips; one tap moves the row to that
      aisle and saves the choice to the catalog. Ignoring the chip leaves the
      item in Other.
- [ ] Given a picked aisle, when the same name is quick-added next time, then
      it lands in that aisle and no chip appears.
- [ ] Given "oat milk" is typed, then the row reads "Oat milk". Only the first
      letter changes: "OAT MILK" stays "OAT MILK".
- [ ] Given "Tomatoes" is typed, then the row reads "Tomatoes". Normalization
      is used only for the catalog and duplicate lookups.
- [ ] Given "Milk" is on this week's list in the same store tab, when "milk"
      is quick-added, then no second row appears ("Eggs" merges into "Egg").
- [ ] Given that row is ticked off, then the merge un-ticks it.
- [ ] `quick_add_item` with the old four arguments behaves as before;
      `anon` cannot call either function; another household's item cannot be
      merged into (pgTAP).

## Edge Cases

- **null/empty:** a blank name is still rejected, client and RPC. A blank or
  null `p_category` files under Other.
- **duplicates/idempotency:** the merge is per store tab: "Milk" on Costco
  does not swallow "milk" typed on the Winco tab. A merge also clears
  "skipped" (adding it again means you need it). A merge keeps the row's name,
  aisle and quantity; quick-add has no quantity to add.
- **concurrency/race:** the merge target is picked on the phone from the list
  it has, so two phones adding the same new name at once, or one phone adding
  it twice before the list refreshes, can still make two rows. The catalog upsert
  from the chip is last-write-wins, as in the long-press sheet.
- **permissions/visibility:** `p_merge_item_id` must be an item on this
  household's plan for that week under the same store, else the RPC inserts
  instead of touching another plan's or tab's row. Both functions stay `security invoker` under RLS.
- **notifications (#71):** a merge adds no row, so it sends no "added to the
  list" push. Re-adding something ticked off is not announced. A follow-up
  issue if wanted: the notify columns are write-once from the client.
- **recipe rows:** a quick-add merged into a recipe row leaves it a recipe
  row. If the recipe later leaves the plan, regeneration removes the row as
  it does today.

## Output / Deliverables

- **API / DB / UI changes:** two RPC signatures widened with defaulted
  arguments; one catalog query on the Shop page; the "Pick aisle" chip and
  aisle sheet.
- **Test checklist:** `shop.test.ts` (sentence case, placement: known, alias,
  unknown, merge per store); `ShoppingPage.test.tsx` (quick-add passes the
  category and merge id; chip shows only for unknown manual items in Other;
  picking an aisle calls the placement RPC with the catalog key); pgTAP for
  the migration.
- **Rollback notes:** the old call shapes still work, so reverting the app
  alone is safe. Reverting the migration needs the 0037 function bodies back.

## Implementation notes

- Drop the old signatures before creating the new ones: `create or replace`
  with a different argument list makes an overload, and a four-argument call
  would then be ambiguous.
- The chip is derived, not stored: a manual item in Other whose key the
  catalog does not know. It survives a reload and shows on both phones, and
  picking "Other" on purpose makes it go away (the catalog then knows it).
- The key for a typed name is `typedNameKey`: lowercase, singular, aliases
  mapped. It deliberately keeps prep, size and packaging words, unlike the
  recipe-side `normalizeListName`: "Crushed tomatoes" is a product, so it must
  not merge into tomatoes or re-file the "tomato" catalog entry. "Tomatoes"
  teaches the catalog "tomato", and an alias ("EVOO") updates its canonical
  entry ("olive oil") instead of making a new one. The long-press sheet passes
  the same key for typed items, catalog loaded or not.

## Open questions

- None. Store: the tab's (owner, in chat, 2026-10-11).
