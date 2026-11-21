# #146 — Free and premium plans

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#146](https://github.com/Milkstraw/Grocery-List/issues/146) |
| **Spec**       | `PLAN.md` §13 (premium tier), §5, §14  |
| **Migration**  | `0041` — claimed in `supabase/migrations/CLAIMS.md` |
| **Depends on** | nothing                                |
| **Blocks**     | the Stripe issue (it flips `households.plan` from a webhook) |
| **Status**     | In progress                            |

## Context

- **Today:** every household gets everything. `public.households`
  (`0001_foundations.sql:16`) has no plan. Nothing counts recipes, imports,
  stores, or members. Members can update their own household row
  (`households_update`, `0001:97`), so a plan column needs a guard.
- **Recipe writes** all insert into `public.recipes`: `save_recipe_version`
  (invoker, `0007`), `add_curated_recipe` (invoker, `0019:93`, calls
  `save_recipe_version`), `import_household` (definer, `0035`),
  `admin_copy_recipe` (definer, `0025`), and RLS allows direct inserts
  (`recipes_all`, `0002:190`). A `before insert` trigger on `recipes` is the
  one place every path crosses.
- **Imports:** `netlify/functions/import-recipe.mts` reads a link or pasted
  text (a PDF is read in the browser by `pdfImport.ts` and sent as text) and
  saves nothing. The client saves through `useCreateRecipe`
  (`src/features/recipes/api.ts:89`) with `importFields`, which sets
  `recipes.imported_at`. That is the marker of a successful import.
  Recipes can be deleted (`detailApi.ts:223`), so a count of rows would give
  back an import, hence a counter table.
- **Stores** are inserted from the client (`settings/storesApi.ts:20`);
  `seed_household` adds one; `import_household` restores them.
- **Members** join through `admin_add_member` and `admin_create_household_for`
  (`0025`) and `create_household` (`0023:114`).
- **Cook mode** is `/recipes/:id/cook` (`CookModePage.tsx`), linked from the
  recipe page.
- **Errors:** `saveErrorMessage` (`recipes/saveErrors.ts`) falls back to the
  database message, so a readable `raise` reaches the recipe forms as is.
- **Files touched:** migration `0041_plan_tiers.sql` and its pgTAP test,
  `src/types/database.ts`, `netlify/functions/import-recipe.mts`,
  `src/lib/plan.ts` (new, pure) and its test, `src/features/settings/PlanSection.tsx`
  (new), `src/app/pages.tsx`, `StoresSection.tsx`, `ExportSection.tsx`,
  `CookModePage.tsx`, `RecipeDetailPage.tsx` (unarchive message),
  `importApi.ts`, `admin/AdminPage.tsx`, `admin/adminApi.ts`, release notes,
  `PLAN.md` §13, `CLAUDE.md`.

## Goal

Every household is `free` or `premium`. Free households are held to:

| Limit | Free | Premium |
| --- | --- | --- |
| Saved recipes, not counting archived ones or ones added from the curated set | 20 | unlimited |
| Successful imports per calendar month (link, paste, PDF) | 5 | unlimited |
| Stores | 2 | unlimited |
| Household members | 2 | unlimited |
| Cook mode | locked | open |

An admin sets the plan. A member sees their plan and usage in Settings.

## Non-goals

- Payments of any kind (next issue).
- Self-serve signup; password reset and change email (their own issues).
- Photo-to-text import (later, premium only).
- Per-user recipe versions (never created by the UI; nothing to lock).
- Limits on planning, the shopping list, notifications, or export.
- Trials, promo codes, per-user plans.

## Acceptance Criteria

Plan and admin

- [ ] Given the migration has run, then every existing household is `premium`.
- [ ] Given a household made by `create_household` or
      `admin_create_household_for`, then it is `free`.
- [ ] Given a platform admin, when they call `admin_set_plan`, then the plan
      changes and an `admin_audit_log` row records it; the admin portal's
      household card has a plan picker that does this.
- [ ] Given a member who is not an admin, when they update `households.plan`
      directly or call `admin_set_plan`, then it is refused (42501).

Limits on a free household (enforced in the database; imports also in the function)

- [ ] Given 20 counted recipes, when a member saves a new recipe or an import,
      then it is refused (`BF402`) with the recipe-limit message and nothing is
      written. Saving versions of an existing recipe still works.
- [ ] Given 20 counted recipes, when a member adds a curated recipe, then it is
      added and is not counted.
- [ ] Given 20 counted recipes, when a member unarchives one, then it is
      refused with the recipe-limit message.
- [ ] Given 5 successful imports this calendar month, when a member asks the
      import function for a link or pasted text, then it answers 402
      `import_limit` before fetching, and the import page says so.
- [ ] Given 5 successful imports this month, when a sixth imported recipe is
      saved anyway (a preview opened earlier), then the save is refused.
- [ ] Given an import that fails or is never saved, then it is not counted;
      deleting an imported recipe does not give the import back.
- [ ] Given 2 stores, when a member adds a third, then it is refused and the
      Stores section shows the limit in place of the add form.
- [ ] Given 2 members, when an admin adds a third, then it is refused with the
      member-limit message.
- [ ] Given a free household, when a member opens cook mode (from the Cook
      button or the URL), then they see what cook mode is, that it is in
      premium, and a link to Settings > Plan. This one is a screen gate: cook
      mode shows data the member can already read.
- [ ] Given a settings import that would go over a limit, then it is refused
      whole with the limit message and nothing is written.

Premium and downgrade

- [ ] Given a premium household, then none of the limits apply.
- [ ] Given a household over a free limit, when it is set to free, then nothing
      is deleted or hidden; only new additions past the limit are refused.

Plan screen

- [ ] Given a free household, Settings > Plan shows "Free", each limit with its
      usage ("14 of 20 recipes"), what premium adds, and that premium is not
      on sale yet.
- [ ] Given a premium household, it shows "Premium" and no limits.

## Edge Cases

- **null/empty:** a household with no import row this month has used 0.
- **duplicates/idempotency:** re-import (`reimport-recipe`) updates a recipe
  and is not an import. A roundup page saved as three recipes is three imports.
- **concurrency/race:** two saves at 19 recipes: the trigger takes a
  transaction advisory lock on the household before counting, so the second
  waits and sees 20.
- **permissions/visibility:** `is_curated` is set only by the trigger from a
  transaction-local flag `add_curated_recipe` raises, never from the client,
  and cannot change on update. The counter table has a select policy for
  members and no write policy; only the definer trigger writes it.
  `households.plan` changes only outside the `authenticated`/`anon` roles
  (admin RPC, service role for the Stripe webhook later).

## Output / Deliverables

- **DB:** `households.plan text not null default 'premium' check in
  ('free','premium')` (the default keeps fixtures and the demo seed as they
  were; the two creating RPCs set `free`); `recipes.is_curated boolean not
  null default false`; `household_imports (household_id, month date, count)`;
  `plan_limits()`; triggers on `recipes`, `stores`, `household_members`,
  `households`; `household_plan(p_household_id)` returning plan, limits, and
  usage; `admin_set_plan(p_household_id, p_plan)`; an admin select policy on
  `households`; `create_household`, `admin_create_household_for`,
  `add_curated_recipe` redefined.
- **Function:** `import-recipe` reads the plan and this month's count with the
  service-role client and answers 402 `import_limit`.
- **UI:** Plan section; cook-mode lock; store limit; limit messages on unarchive
  and restore; import-limit message; admin plan picker.
- **Test checklist:** pgTAP `0041_plan_tiers.test.sql` (each refusal, curated
  not counted, counter not given back on delete, plan guard, admin RPC,
  defaults); Vitest `src/lib/plan.test.ts`, `import-recipe` handler test,
  `PlanSection` and `CookModePage` tests; e2e: a free household sees the cook
  mode lock.
- **Rollback notes:** set every household to `premium` and the limits stop.
  Dropping the column needs a migration that also drops the triggers.

## Implementation notes

- The limit numbers live once, in `plan_limits()`; the client reads them from
  `household_plan`, never its own copy.
- Plan-limit refusals use errcode `BF402` and a message written for the
  household, so `saveErrorMessage` shows it unchanged. `src/lib/plan.ts`
  `planLimitMessage(error)` gives other call sites the same text.
- A restored backup counts its curated recipes as the household's own (the
  export does not carry `is_curated`), and does not count imports.
- Known ceiling: a hand-built client can save an import without
  `imported_at` and skip the count; it is still held to 20 recipes.

## Open questions

None. Decisions from the owner are on the issue (2026-11-16).
