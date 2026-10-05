# #76 — Grocery list shows "1 cup + 8 oz water" instead of "16 fl oz"

|                |                                                                                       |
| -------------- | ------------------------------------------------------------------------------------- |
| **Issue**      | [#76](https://github.com/Milkstraw/Grocery-List/issues/76)                            |
| **Spec**       | `PLAN.md` §4.7 (generate the grocery list; this spec changes step 4), §3, §4.8        |
| **Migration**  | `0035` (claimed in `supabase/migrations/CLAIMS.md`)                                   |
| **Depends on** | #83 (list ignores sizes): same merge code and catalog. Built on its branch, see below |
| **Blocks**     | nothing                                                                               |
| **Status**     | Built                                                                                 |

## Context

- **Today:** `parse.ts` maps `ounce` and `oz` to the unit `oz`, which `units.ts`
  defines as **weight**; `fl oz` is volume and already merges with cups.
  `mergeIngredients` (`src/lib/ingredients/merge.ts`) sums parts only when
  `sameKind(...)` holds, so `1 cup water` and `8 oz water` become two parts,
  `1 cup + 8 oz`. `PLAN.md` §4.7 step 4 says "Never convert volume↔weight",
  which is right for flour and cheese and wrong for a liquid, where a bare `oz`
  is a fluid ounce.
- **How a list row is drawn.** `merge.ts` stores `quantity`, `unit` and the text
  `quantity_display`. The Shop tab does not show the text for a measured total:
  `itemQuantity` (`shop.ts:164`) re-formats the stored total in **the viewer's**
  unit system, and `formatQuantity` rolls cups up to quarts and gallons. That is
  why a metric user sees ml, and it is also why the list cannot keep a liquid in
  `fl oz` from the stored total alone: 16 fl oz would read "2 cups" again.
- **Decided (owner, 2026-09-30):** (1) a **Liquid** checkbox on each catalog
  ingredient, not a hard-coded list; (2) liquid totals display in **fl oz** for
  US units, because that is what store labels use.
- **A third piece the issue does not mention.** The row needs to know it is a
  liquid when it is drawn, and `plan_items` is a snapshot: nothing on it joins
  back to the catalog (`0003`), and the catalog's `is_staple` and `category` are
  copied onto it at generation for the same reason. So `plan_items` gets
  `is_liquid` too, written by `generate_plan_items`. The alternative, loading the
  whole catalog on the Shop tab and the sources page to look the flag up, adds a
  query that grows with use to every list open.
- **Files touched:**
  - `supabase/migrations/0035_liquid_fl_oz.sql` — **new.** The two columns, the
    backfill (`mark_common_liquids`), and `seed_household`, `generate_plan_items`,
    `import_household`, `merge_size_variant_catalog_entries` (#83) and
    `set_item_placement` carrying the flag.
  - `supabase/tests/0035_liquid_fl_oz.test.sql` — **new.** pgTAP.
  - `src/types/database.ts` — regenerated.
  - `src/lib/units.ts` — `formatLiquid`; plurals are untouched.
  - `src/lib/ingredients/merge.ts` — a liquid reads `oz` as `fl oz`, and displays
    in `fl oz`; `GeneratedItem` and `CatalogEntry` carry `is_liquid`.
  - `src/features/plans/shop.ts`, `shopApi.ts`, `listApi.ts` — the flag on the
    item, read and restored; the catalog query selects it.
  - `src/features/settings/catalogApi.ts`, `CatalogItemSheet.tsx`,
    `CatalogSection.tsx` — the **Liquid** checkbox beside **Staple**, a badge.
  - `supabase/seed.sql` — the dev list rows carry the flag from the catalog.
  - `PLAN.md` — §3 (the columns) and §4.7 (the exception and the display rule).
  - `src/features/releases/notes.ts` — one `fixed` line.
  - `supabase/migrations/CLAIMS.md` — the `0035` row goes to `merged`.
  - `e2e/liquid-fl-oz.spec.ts` — **new.** The phone flow.
- **Files read for reference:** `0014_generate_plan_items.sql`,
  `0018_import_household.sql`, `0023_account_approvals.sql` (`seed_household`),
  `src/features/plans/ItemSourcesPage.tsx`.
- **Stacked on #83.** #83 (PR #108) is open and not yet merged; this branch is
  cut from its tip at the owner's request, so its PR will show #83's commits until
  #108 merges. It adds no file #83 changes except `merge.ts` and `merge.test.ts`,
  which it extends. Migration `0035` follows `0034`, which the owner has already
  applied.

## Goal

- A bare `oz` of a liquid adds up with the cups, tablespoons and millilitres of
  the same ingredient: one row, in `fl oz` (US) or `ml` / `l` (metric).
- Which ingredients are liquids is the household's choice, set in Settings.
- Solids are never converted between weight and volume.

## Non-goals

- Converting between weight and volume for solids (flour, sugar, cheese). That
  needs a density per ingredient and is a separate feature.
- Changing how recipes **display** `oz`. Only the grocery-list merge and display.
- Rewriting already-generated lists; the fix applies the next time one is
  generated. A liquid ticked after a list exists changes nothing on it until then.
- Marking ingredients liquid from their name at list time. The catalog flag is
  the only source; no catalog entry means not liquid.

## Acceptance Criteria

- [x] Given water is marked liquid, and `1 cup water` and `8 oz water` are on
      one plan, when the list is generated, then the row is `16 fl oz water`.
- [x] Given `8 oz water` and `8 oz water`, then the row is `16 fl oz water`, or
      `473 ml` for a metric-units user.
- [x] Given `2 cups milk` and `1 quart milk` (no `oz` at all), then the row is
      `48 fl oz milk`: liquids always show in fl oz, not cups or quarts.
- [x] Given `1 cup shredded cheddar` and `8 oz cheddar` (cheddar is not a
      liquid), then the row stays `1 cup + 8 oz`. A solid is never converted from
      weight to volume.
- [x] Given `1 cup flour` and `200 g flour`, then the row stays `1 cup + 200 g`
      (unchanged).
- [x] Given an ingredient with no catalog entry, then it is treated as not
      liquid (today's behaviour).
- [x] Given the catalog sheet in Settings, when the owner ticks **Liquid** on
      "coconut milk" and regenerates the list, then its bare-`oz` lines merge with
      its cups.
- [x] Given the migration runs, then existing households' water, milk, broth,
      stock, oil and vinegar entries (and the seed's) are marked liquid, and
      nothing else changes.
- [x] Given a purchase hint (milk bought by the half gallon), then it still works
      from the fl oz total (read as: `64 fl oz` of milk still gets `½ gallon, buy
1 half gallon`, the hint's existing form).
- [x] The item's sources page still shows each line exactly as the recipe wrote it
      (`8 oz water`).
- [x] Vitest tests for the merge and display rules. A pgTAP test covers the column
      default, the backfill, and that a member of another household cannot flip the
      flag.

Added by this spec:

- [x] Given a liquid item on the list, when it is shown, then it reads in fl oz
      for a US viewer and in ml or l for a metric one, whichever unit the total was
      stored in (the stored `plan_items.is_liquid` is what says so).
- [x] Given a household restored from an export, then its catalog and its list keep
      their liquid flags, and an export from before the flag leaves a household's
      liquids alone.

## Edge Cases

- **null/empty:** no `is_liquid` on a catalog row read by an older client is
  `false`, as is a list row from before the migration.
- **duplicates/idempotency:** the backfill only ever sets `true` on matching
  names, so running it again changes nothing. A name already marked stays marked.
- **a liquid with a weight line** (`1 lb honey`-style, or `200 g` of stock): only a
  bare `oz` is read as fluid. `lb`, `g` and `kg` stay weight and are their own part
  of the row, as before; they are not converted.
- **a liquid with a countable line** (`1 can broth`): a separate part, as before.
- **`fl oz` written out:** unchanged, it is already volume.
- **a spoonful:** under a fluid ounce, a total stored in teaspoons or tablespoons
  reads in spoons (`1 tsp` of soy sauce is a sixth of an ounce, which an eighth
  would misstate by a quarter, and `¼ tsp` would read three times too much); the
  same for a total stored in ml (`5 ml` is `1 tsp`). From one fluid ounce up it is
  `fl oz`: `2 tbsp` is `1 fl oz`. A fraction stored in `fl oz` keeps its unit.
- **a mixed row** (`8 fl oz + 200 g`) is shown as stored, in the family of its
  first line, as every mixed row always was: the viewer's unit system applies to
  a single total. The metric rule is for a row with one total.
- **the checkbox** says "from the next list": ticking Liquid changes nothing on a
  list already generated, and the label says so.
- **a list generated before this ships** keeps its old rows (`is_liquid` is false
  on them) until it is regenerated; Settings changes do not regenerate a list,
  for the flag or any other. The existing non-goal, stated again.
- **a liquid stored in cups or ml:** the first unit family still wins the stored
  total; the display converts. `250 ml` + `1 cup` of water is 486 ml stored, read
  as `16 ⅜ fl oz` by a US viewer.
- **metric viewer:** `ml` below a litre, `l` from a litre up, as every metric
  volume.
- **permissions/visibility:** the flag is a column on rows the catalog's and the
  plan's existing policies already cover; nobody can flip a flag on another
  household's row. The functions that set it are not callable by `anon`.

## Output / Deliverables

- **API / DB / UI changes:** `ingredient_catalog.is_liquid` and
  `plan_items.is_liquid`, both `boolean not null default false`. The Settings
  catalog sheet gets a **Liquid** checkbox (48 px target) beside **Staple**, and
  the catalog list a "liquid" badge beside "staple". The list reads a liquid's
  total in fl oz or ml.
- **Test checklist:**
  - `merge.test.ts`: every criterion above with water, milk, cheddar and flour;
    no catalog entry; coconut milk once marked; the purchase hint; sources as
    written; a liquid with a weight and a count line; `is_liquid` on the item.
  - `units.test.ts`: `formatLiquid` for US, metric, from each unit family, and for a
    spoonful.
  - `shop.test.ts`: `itemQuantity` for a liquid and a non-liquid, both systems.
  - `CatalogItemSheet` / `CatalogSection` tests: the checkbox saves, the badge shows.
  - `supabase/tests/0035_liquid_fl_oz.test.sql`: the column defaults, the name rule
    (including `tuna in oil`), the backfill marks what the issue lists and nothing
    else (sour cream, coconut milk, butter, rice, tuna in oil stay) and a second run
    marks nothing, another household cannot flip the flag, `seed_household` marks
    the seed's liquids, `generate_plan_items` writes the flag, `import_household`
    carries both flags and an old file does not wipe them, the size merge keeps a
    ticked flag.
  - `e2e/liquid-fl-oz.spec.ts` (iPhone 13): two recipes, "1 cup milk" and "8 oz
    milk"; the list reads `16 fl oz`, the sources page shows both lines as written.
  - `npm run check:export` is **not run** (no export shared).
- **Rollback notes:** reverting the code puts `1 cup + 8 oz` back. The columns are
  harmless to leave.

## Implementation notes

**The merge.** For an item whose catalog entry (found by the #83 list name) has
`is_liquid`, a line whose unit is exactly `oz` is counted as `fl oz`, so it sums
with the other volume parts. The item keeps `is_liquid: true`. Its display text
is built with `formatLiquid`, which reads a volume total in `fl oz` for the
family the first line used (US) or in ml / l (metric); parts that are not volume
display as they always did and join with ` + `. Sources keep each line's own
unit (`oz`), so the sources page reads `8 oz`.

**`formatLiquid(total, unit, system)`** in `units.ts`: US is the total converted
to `fl oz` and written as a mixed number, with no roll-up to cups; metric is
`formatQuantity(..., 'metric')`, which already rolls ml up to l.

**The purchase hint.** A liquid's purchase unit of `oz` is read as `fl oz`, so
"8 oz soy sauce" bought in 10 oz bottles reads `8 fl oz, buy 1 10 fl oz`.

**The row.** `itemQuantity` uses `formatLiquid` when the item is a liquid and its
unit is a volume; everything else is unchanged. `plan_items.is_liquid` is read in
the three places that read an item and restored with the item.

**The backfill rule.** `is_common_liquid(name)` is true when the name ends in one
of: `water`, `milk`, `buttermilk`, `cream`, `half-and-half`, `half and half`,
`broth`, `stock`, `juice`, `oil`, `vinegar`, `wine`, `beer`, `soy sauce`, and is
not one of the exceptions that name something else or that the owner's own
example leaves to be ticked by hand: `sour cream`, `ice cream`, `coconut milk`,
`powdered milk`, `dry milk` (a hyphen counts as a space), `coconut cream`, nor anything packed in a liquid (a name containing
" in ": `tuna in oil`, `tomatoes in juice`, which are bought and measured by
weight). `mark_common_liquids()` applies it to every existing household's
catalog (the migration calls it; it only ever sets true, so it can run again) and
`seed_household` uses it for the starter set, so the seed's `milk`, `heavy
cream`, `olive oil`, `vegetable oil`, `soy sauce` and `chicken broth` are liquid.

**The five replaced functions.** `seed_household`, `generate_plan_items`,
`import_household`, #83's `merge_size_variant_catalog_entries` and
`set_item_placement` (it creates a catalog entry when a list item is first
placed, so a new "oat milk" entry takes `is_common_liquid`) are each
replaced whole (`create or replace`), with the smallest edit. The diff against
the earlier version was checked to be only that. `import_household` takes the
flag from the file when the file states it (an explicit `false` is restored
unticked); a new entry from a file that does not state it takes
`is_common_liquid`, and an existing entry it does not state keeps its own flag,
so restoring an old export cannot wipe a household's liquids. `is_common_liquid`
is pure, so it is executable by `authenticated` (the invoker-rights
`set_item_placement` calls it) and not by `anon`. The merge
function now keeps a ticked Liquid when it merges a variant into a plain entry
(`or`), so running it again cannot lose one.

**Order of work.** #83 first (its PR is open); this builds on its `merge.ts`.

## Open questions

- None. **Assumptions recorded:** (1) `plan_items.is_liquid` is added, which the
  issue does not list, because the list row is drawn from the stored total at
  view time; (2) the issue's "`64 fl oz, buy 1 half gallon`" is read as the hint
  keeping its existing form (`½ gallon, buy 1 half gallon`) next to a total that
  now reads `64 fl oz`; (3) `coconut milk` is deliberately not backfilled, since
  the issue's example has the owner ticking it; (4) import restores the flags, so
  `import_household` is replaced too.
