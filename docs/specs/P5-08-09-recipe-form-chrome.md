# P5-08 / P5-09 — The recipe form: primary action on top, failures that say why

|                   |                                                        |
| ----------------- | ------------------------------------------------------ |
| **Phase / tasks** | P5 — P5-08, P5-09                                      |
| **Spec**          | `PLAN.md` §4.3 (the last three bullets), §12           |
| **Depends on**    | `P5-07-add-to-day-screen.md` — **only** for the recipe-detail half of P5-08 (the `?day=` parameter). Everything else is independent and can start now. |
| **Blocks**        | nothing                                                |
| **Status**        | Not started                                            |

## Context

Two complaints about the same screen, both cheapest to fix in one pass because
they touch the same three files.

**P5-08 — the primary action is below the fold.** `RecipeForm`
(`src/features/recipes/RecipeForm.tsx`) renders its buttons last, after title,
servings, times, the ingredient textarea, the parsed preview, instructions,
notes and the whole tag picker:

```tsx
<div className="flex flex-col gap-3">
  {buttons.map((action, i) => ( … ))}
</div>
```

So saving an import that needed no edits means scrolling past everything to
reach "Save recipe". Same for manual entry and for edit. The bar goes to the
**top**, not the bottom, because the floating pill nav owns the bottom of the
screen (§12).

The same applies to "Add to this week" on `RecipeDetailPage`, which sits below
the ingredients and steps. Arriving from the add screen of §4.5a, where the
intent is already "put this on Monday", it belongs on top.

**P5-09 — a failed save says nothing useful.** Three call sites collapse every
failure into one line:

- `src/features/recipes/NewRecipePage.tsx:27` — `'Could not save the recipe. Try again.'`
- `src/features/recipes/ImportRecipePage.tsx:206-209` — the same, with a
  `STALE_SAVE` branch
- `src/features/recipes/EditRecipePage.tsx:96-101` — `'Could not save. Try again.'`,
  with the one `STALE_SAVE` branch that proves the pattern works

Meanwhile `save_recipe_version` (migration 0006) already raises four distinct
SQLSTATEs:

| SQLSTATE | Raised when                                                        | Line in `0006_save_recipe_version.sql` |
| -------- | ------------------------------------------------------------------ | -------------------------------------- |
| `BF409`  | someone else saved first (stale `p_expected_updated_at`)            | `:96`, `:131`                          |
| `42501`  | this version cannot be edited by you                                | `:133`                                 |
| `22023`  | malformed input (`p_kind`, `p_ingredients` not an array, no original) | `:38`, `:41`, `:47`                   |
| `P0002`  | recipe not found                                                     | `:80`                                  |

`onError` reports the error and then throws the text away.

**The reported trigger is not the cause.** The report was "a save failed
because a quantity was missing". Nothing in the schema or in the RPC requires a
quantity: `recipe_ingredients.quantity` and `.unit` are both nullable, and
"Salt" is a real line. **Reproducing the actual failure is part of this task.**
Start by saving a recipe with a quantity-less row against the local stack
(`npx supabase start`, `npm run dev:local`) and capture the real error before
writing the mapping. If it does not fail, say so and treat the field-marking
half as the deliverable it is anyway.

**Files touched**

- `src/features/recipes/RecipeForm.tsx` — the sticky bar; `Field` takes an
  error; validation before submit.
- `src/features/recipes/IngredientPreview.tsx` — marks the offending row.
- `src/features/recipes/RecipeForm.test.tsx` — **new** (there is none today).
- `src/features/recipes/NewRecipePage.tsx`,
  `src/features/recipes/ImportRecipePage.tsx`,
  `src/features/recipes/EditRecipePage.tsx` — use the shared message mapper.
- `src/features/recipes/saveErrors.ts` — **new.** Pure SQLSTATE → sentence.
- `src/features/recipes/saveErrors.test.ts` — **new.**
- `src/features/recipes/RecipeDetailPage.tsx` — "Add to this week" on top when
  arrived from the add screen.
- Existing tests to keep green: `ImportRecipePage.test.tsx`,
  `EditRecipePage.test.tsx`, `NewRecipePage.test.tsx`,
  `RecipeDetailPage.test.tsx`.

## Goal

- An import that needs no edits saves in one tap, with no scrolling.
- A form with one action has that action only in the top bar; a form with
  several keeps the primary one on top and the full row at the bottom, because
  choosing between "Update original" and "Save as our version" is a deliberate
  act that belongs after reading.
- A save that fails names its reason, and a reason that belongs to a field is
  shown on that field.
- Submit validates first, stops, and puts the first bad field on screen and in
  focus.
- Quantity and unit are explicitly **not** required and nothing added here may
  reject a row for lacking them.

## Non-goals

- No form library. No `react-hook-form`, no `zod`. The form is controlled
  `useState` today and stays that way; validation is a pure function over the
  values it already holds.
- Not restyling the form. Tokens, spacing and type stay as they are.
- Not changing `save_recipe_version`. Its SQLSTATEs are already right; this is
  about carrying them to the user.
- Not adding a bottom action bar. §12: the pill nav owns the bottom.
- No toast redesign; keep `sonner`.

## Acceptance Criteria

### The sticky bar (P5-08)

- [ ] Given the import preview at 390 px with a full recipe, when the page
      first renders, then "Save recipe" is visible without scrolling.
- [ ] Given a form with one action, when it renders, then the action appears in
      the top bar and **not** at the bottom of the form.
- [ ] Given the edit form (two actions: "Update original", "Save as our
      version"), when it renders, then the primary action is in the top bar and
      the full row of both actions is at the bottom; tapping either place runs
      the same `submitWith(actionId)`.
- [ ] Given the form is scrolled, when the user scrolls, then the bar stays
      stuck to the top of the form, over the content, and does not cover the
      title field's label at rest.
- [ ] Given a phone keyboard is open at 390 px, when a field near the top is
      focused, then the bar still clears 48 px of tappable height and does not
      sit under the keyboard accessory.
- [ ] Given `pending`, when a save is in flight, then both copies of the
      primary action show "Saving…" and are disabled (unchanged semantics).
- [ ] Given a recipe reached from the add screen (`/recipes/:id?week=…&day=…`),
      when the detail page renders, then "Add to this week" is above the
      ingredients; reached any other way it stays where it is today.

### Validation before sending (P5-09)

- [ ] Given an empty title, when the user submits, then the request is not
      sent, the title input carries `aria-invalid="true"`, a message names the
      problem beside it, and the field is scrolled into view and focused.
- [ ] Given an ingredient row whose **name** is blank, when the user submits,
      then the request is not sent and that row's name input is marked
      `aria-invalid="true"` with a message.
- [ ] Given an ingredient row with a name and **no quantity and no unit**
      ("Salt"), when the user submits, then the save proceeds and succeeds.
- [ ] Given two problems (blank title and a blank row name), when the user
      submits, then both are marked and the **first** one is the one scrolled
      to and focused.
- [ ] Given a field was marked, when the user edits it to something valid, then
      the mark and the message clear without needing another submit.

### Server errors that name themselves (P5-09)

- [ ] Given the RPC raises `BF409`, when the save fails, then the message is
      the stale-save sentence the edit screen already shows.
- [ ] Given `42501`, then the message says the caller may not edit that
      version.
- [ ] Given `22023`, then the message says the recipe could not be read and
      names the ingredients as the likely cause.
- [ ] Given `P0002`, then the message says the recipe no longer exists.
- [ ] Given an error with no mapping, then its own `message` is shown rather
      than a catch-all, and `reportError` is still called.
- [ ] Given any of the above, when the failure is shown, then the form keeps
      every value the user typed.
- [ ] `npm run lint && npm run typecheck && npm test` pass.

## Edge Cases

- **null/empty:** a title of only whitespace is empty (`title.trim()`). An
  ingredient textarea that is entirely empty is **allowed** — a recipe with no
  ingredients is odd but not invalid, and `save_recipe_version` accepts an
  empty array. A section header line ("For the glaze:") produces no row and
  must not be validated as one. `quantity: null`, `unit: null`, `prep_note:
  null` are all valid.
- **duplicates/idempotency:** the top bar and the bottom row are two buttons
  running one handler; submitting from both in quick succession must not send
  two saves. The existing `pending` guard at the top of `submitWith` already
  covers this — keep it and test it.
- **concurrency/race:** `BF409` is exactly the concurrent case; its message
  must tell the user their copy is stale and what to do (reload the recipe),
  not just "try again". Do not auto-retry a stale save.
- **permissions/visibility:** `42501` means RLS or the locked-original rule
  refused this version. The message must not suggest retrying; it should point
  at "Save as our version" where that applies. Never expose the raw Postgres
  message for `42501` beyond the mapped sentence.

## Output / Deliverables

**UI changes — `RecipeForm.tsx`**

- New prop nothing needs to pass: derive the layout from `buttons.length`.

  ```tsx
  const buttons = actions ?? [{ id: 'save', label: submitLabel }];
  const primary = buttons[0]!;
  const showBottomRow = buttons.length > 1;
  ```

- The bar: `sticky top-0 z-10` on a container with the page background
  (`bg-cream`/`bg-surface` per §12 tokens — read `src/index.css` for the token
  in use) and the existing pill button inside it. Give it a small bottom
  padding so content scrolling under it does not touch the button.
- **`Field` is not a recipe component.** It lives in `RecipeForm.tsx` but
  `src/features/auth/SignInPage.tsx` (three fields) and
  `src/features/auth/NoHouseholdPage.tsx` import it too, so anything added here
  lands on the sign-in and create-household screens as well. That is probably
  desirable — a sign-in form that marks a bad email is better than one that
  does not — but it must be deliberate: render those two screens in a test
  after the change and confirm nothing shifted. Widening the `children`
  callback is safe (TypeScript accepts a one-argument function where a
  two-argument one is expected), so no call site breaks.

- `Field` gains an optional `error?: string`:

  ```tsx
  export function Field({ label, error, children }: {
    label: string;
    error?: string;
    children: (id: string, invalid: boolean) => ReactNode;
  })
  ```

  It renders the message in `text-danger` beneath, with
  `aria-describedby` wiring, and passes `invalid` so the caller sets
  `aria-invalid`. The `danger` ring is already drawn by the `Input` styles for
  `aria-invalid` — confirm in `src/components/ui/input.tsx` and, if it is not,
  add it there once rather than per-field.

- `IngredientPreview` gains `errors?: Record<number, string>` keyed by row
  index and marks the **name** input of those rows with `aria-invalid` and a
  message. Nothing marks quantity or unit.

- Validation is a pure exported function, tested on its own:

  ```ts
  // src/features/recipes/RecipeForm.tsx (or a sibling module)
  export interface FormErrors { title?: string; rows?: Record<number, string> }
  export function validate(values: { title: string; ingredients: IngredientRow[] }): FormErrors
  ```

  `submitWith` runs it after `reparse()` (so the textarea's latest text is
  covered), stores the result in state, and returns early when it is non-empty
  after scrolling the first offending element into view
  (`element.scrollIntoView({ block: 'center' })` then `.focus()`).

**UI changes — `RecipeDetailPage.tsx`**

- When the URL carries the add-screen parameters (`?week=…&day=…`, see
  `P5-07-add-to-day-screen.md`), render the "Add to this week" action in a
  sticky top bar of the same shape and keep the rest of the page unchanged.
  Without those parameters, nothing moves.

**New module — `src/features/recipes/saveErrors.ts`**

```ts
/** Postgres SQLSTATEs save_recipe_version raises (migration 0006), as sentences. */
export function saveErrorMessage(error: unknown): string
```

Pure, no imports from Supabase. Reads `(error as { code?: string }).code`,
falls back to `(error as { message?: string }).message`, and only then to a
generic line. `STALE_SAVE` in `detailApi.ts:308` stays the single source for
the `BF409` constant — import it rather than re-typing the string. The three
pages call `saveErrorMessage(error)` inside their existing `onError`, keeping
their `reportError` call.

**API / DB changes**

- None.

**Test checklist**

`src/features/recipes/saveErrors.test.ts`

- [ ] each of `BF409`, `42501`, `22023`, `P0002` returns its own distinct
      sentence
- [ ] an unmapped code with a message returns that message
- [ ] an error that is not an object returns the generic line

`src/features/recipes/RecipeForm.test.tsx` (new)

- [ ] one action renders in the top bar and not at the bottom
- [ ] two actions render the primary on top and both at the bottom, and each
      bottom button calls `onSubmit` with its own `actionId`
- [ ] a blank title blocks submit, marks the title `aria-invalid`, and
      `onSubmit` is never called
- [ ] a blank ingredient name blocks submit and marks that row
- [ ] a row with a name and no quantity or unit submits, and the values reach
      `onSubmit` with `quantity: null, unit: null`
- [ ] with two problems, the title is the one focused
- [ ] fixing a marked field clears the mark without a second submit
- [ ] `pending` disables both copies of the primary action

Existing suites to update rather than rewrite

- [ ] `ImportRecipePage.test.tsx`: assert the save happens without scrolling —
      i.e. the save control is rendered before the ingredient textarea in DOM
      order — and that a mapped error shows its own sentence
- [ ] `EditRecipePage.test.tsx`: still picks the right action per button, from
      both bar and bottom row
- [ ] `NewRecipePage.test.tsx`: mapped error message

Manual check

- [ ] at 390 px with a keyboard open, the bar clears 48 px and nothing is
      covered — check on the deploy preview or the iPhone, not only in jsdom

**Rollback notes**

- Front-end only. Reverting restores the old layout and the generic toast; no
  data shape changes, no migration, nothing written differently.
- `saveErrors.ts` is additive; if the mapping turns out wrong for one code, fix
  that one branch rather than reverting the module.

## Implementation notes

- **Reproduce first (P5-09).** Before writing the mapping, save a
  quantity-less ingredient on the local stack and record what actually
  happens. Put the finding in the commit message. If the real failure turns out
  to be something else (a `22023` from a malformed `p_ingredients`, a
  client-side throw before the RPC), that is the bug to fix and this spec's
  mapping is the safety net around it.
- **Two commits, not one.** `P5-08: …` and `P5-09: …`, per the commit style in
  `CLAUDE.md`. They touch the same file but are separate changes and separate
  done conditions.
- Keep `validate` pure and exported so it is testable without rendering. It
  takes the same `IngredientRow[]` the form already holds after `reparse()`.
- Do not mark rows by matching on `raw_text`; row index is the key, and
  `IngredientPreview` already keys on index.
- The `aria-invalid` ring: `src/components/ui/input.tsx` is the one place to
  change if the ring is missing. One change, every field.
- Sticky positioning inside a scrolling page container: check
  `src/app/AppShell.tsx` for where the scroll container actually is before
  reaching for `position: fixed`. `sticky` inside the form is the lazy option
  and should work; `fixed` would need to know the container's width.

## Open questions

- The exact sentences. Draft them, keep them short and plain (the app's voice
  elsewhere: "Offline. Changes will sync when you're back."), and let the owner
  correct the wording in review rather than blocking on it.
