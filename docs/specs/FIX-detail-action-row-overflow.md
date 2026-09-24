# FIX — Cook mode and Edit pushed off the recipe detail screen

|                   |                                                             |
| ----------------- | ----------------------------------------------------------- |
| **Phase / tasks** | Fix — no task id; regression from P5-08 (PR #60)            |
| **Spec**          | `PLAN.md` §12, `docs/specs/P5-08-09-recipe-form-chrome.md`  |
| **Depends on**    | nothing                                                     |
| **Blocks**        | nothing                                                     |
| **Status**        | Done                                                        |

## Context

- **Today:** at the foot of a household recipe's detail page the action row is
  `Add to this week` + Cook mode (52 px circle) + Edit (52 px circle). On a
  phone the two circles sit off the right edge of the screen: Cook mode is
  clipped, Edit is gone.
- **Cause:** PR #60 hoisted the Add button into a shared `addToWeekButton` so
  the picking flow (P5-08) could also show it in a sticky bar at the top, and
  gave it `className="w-full grow"`. In the flex row, `width: 100%` becomes the
  button's flex-basis, and every `Button` carries `shrink-0` from its base
  variant, so nothing in the row can shrink. The row asks for
  100% + 2 × 52 px + 2 × 10 px gap and overflows by 124 px. Before #60 the
  button in this row was `className="grow"`, which worked.
- **Files touched:** `src/features/recipes/RecipeDetailPage.tsx` — the shared
  button goes back to `grow` (plus `min-w-0`), and the sticky bar becomes a
  flex container so `grow` still fills it.
- **Files read for reference:** `src/components/ui/button.tsx` (the `shrink-0`
  base class).

## Goal

- Cook mode and Edit sit fully on screen at every phone width, with the Add
  button filling what is left.
- The picking-mode sticky bar keeps its full-width Add button.

## Non-goals

- Removing `shrink-0` from the shared `Button` — other screens rely on it.
- Any change to the curated row (`Add to our library` + Cook mode); it already
  uses `grow` and was not broken.

## Acceptance Criteria

- [x] Given a household recipe at 390 px wide, the Add, Cook mode, and Edit
      buttons all lie within the viewport and the Add button fills the rest of
      the row.
- [x] Given the same at 320 px wide, the same holds.
- [x] Given the picking flow (`?week=…&day=…`), the sticky Add button spans
      the full width of its bar.

## Edge Cases

- **null/empty:** n/a — layout only.
- **duplicates/idempotency:** n/a.
- **concurrency/race:** n/a.
- **permissions/visibility:** the curated row is unchanged.

## Output / Deliverables

- **API / DB / UI changes:** two class changes in `RecipeDetailPage.tsx`.
- **Test checklist:** jsdom does no layout, so the unit suite cannot see this.
  Checked by rendering the row with the app's built CSS in Chromium at 320 and
  390 px and measuring each button's box against the viewport.
- **Rollback notes:** revert the commit.

## Implementation notes

- `grow` does nothing inside a block `div`; that is why the sticky bar needs
  `flex` once `w-full` is gone.
- `min-w-0` lets the Add button give up width before the circles would ever be
  pushed, whatever its label.
