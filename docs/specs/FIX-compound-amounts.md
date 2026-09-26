# FIX — Compound amounts ("¼ cup + 2 tbsp")

|                   |                                                  |
| ----------------- | ------------------------------------------------ |
| **Phase / tasks** | Bug fix, outside the phase chains                |
| **Spec**          | `PLAN.md` §4.3, §4.7, §10                        |
| **Depends on**    | nothing                                          |
| **Blocks**        | nothing                                          |
| **Status**        | Done                                             |

## Context

- **Today:** Mealime (and other sites that scale recipes) write amounts that
  do not fit one unit as a sum: `¼ cup + 2 tbsp almond flour`,
  `2 tbsp + 2 tsp soy sauce`. `parse-ingredient` reads the first amount and
  leaves the rest in the description, so the saved row is quantity ¼, unit
  cup, name `+ 2 tbsp almond flour`. The quantity is short, the name is
  wrong, and the grocery list cannot merge it with plain `almond flour`.
  Reported on the Mealime chicken fried rice (soy sauce) and coconut chicken
  strips (almond flour).
- **Files touched:** `src/lib/ingredients/parse.ts` — fold a `+`/`plus`
  second amount into the first; `src/lib/ingredients/parse.test.ts` — cases.
- **Files read for reference:** `src/lib/units.ts` (`convert`, `sameKind`).

## Goal

- `A unitA + B unitB name` with both units measured and of the same kind
  (volume or weight) parses to one row: quantity `A + B` expressed in unitA,
  unit unitA, name `name`.

## Non-goals

- Re-importing recipes already saved. They keep their stored rows; the user
  re-imports from the recipe's source link (or edits the line) to pick up
  the fix.
- Ranges combined with sums (`1–2 cups + 1 tbsp`): left as parsed today.

## Acceptance Criteria

- [x] `¼ cup + 2 tbsp almond flour` → 0.375 cup, name `almond flour`.
- [x] `2 tbsp + 2 tsp low sodium soy sauce` → 2.667 tbsp, name
      `low sodium soy sauce`.
- [x] `1 cup plus 2 tablespoons flour` → 1.125 cup, name `flour`.
- [x] `1 lb + 4 oz ground beef` → 1.25 lb.
- [x] Mismatched kinds (`1 cup + 2 oz cheese`) are not summed.
- [x] `raw_text` always keeps the line as written.

## Edge Cases

- **null/empty:** no second amount after `+` → line parsed as today.
- **mismatched kinds / unmeasured units:** not summed; behaviour unchanged.
- **metric first unit:** `100 ml + 1 tbsp` converts the tbsp into ml.

## Output / Deliverables

- **API / DB / UI changes:** none. Pure parser change.
- **Test checklist:** new cases in `parse.test.ts`.
- **Rollback notes:** revert the commit.

## Implementation notes

Quantities are rounded to three decimals, matching `parse-ingredient`.
