# P8-01 / P8-02 — Home page groundwork: the PWA entry point and the demo household

|                   |                                                    |
| ----------------- | -------------------------------------------------- |
| **Phase / tasks** | P8 — P8-01, P8-02                                  |
| **Spec**          | `PLAN.md` §15 ("The installed app must not land here", "Screenshots of a demo household") |
| **Depends on**    | nothing                                            |
| **Blocks**        | `P8-03-04-home-page.md` — both halves              |
| **Status**        | Not started                                        |

## Context

§15 puts a public marketing page at `/`. Two things have to be true **before**
that route exists, and both are cheap, so they ship first and separately.

**P8-01 — the installed app must not land on the marketing page.**
`public/manifest.webmanifest` has `"start_url": "/"`. Left alone, the day `/`
becomes the marketing page, every launch of the installed iPhone app opens it.
`start_url` becomes `/recipes`; `id` stays `/` so the install keeps its
identity rather than registering as a new app; `scope` stays `/`, which P3-01
needed so iOS does not open non-entry routes in a browser view. Shipping this
**before** the route exists means no install ever lands on the marketing page,
not even for one deploy.

Current file:

```jsonc
{
  "id": "/",
  "name": "Basketful",
  "start_url": "/",   // ← the change
  "scope": "/",
  …
}
```

`index.html` explains why `scope` matters (read the comment there before
touching anything); `public/sw.js` caches `'/'`, `'/index.html'` and
`'/manifest.webmanifest'` as its shell and is already network-first for
navigations.

**P8-02 — a demo household to screenshot.** The landing page needs screenshots
of a full app, and hand-captured images rot: the first redesign leaves the page
advertising a UI that no longer exists and nobody re-shoots them. Generated
ones break visibly instead. So: a migration seeds one household, **"The Sample
Kitchen"**, with **no members**, a week of `plan_days` and `plan_recipes` drawn
from the **curated recipes that are already global** (so no new content is
invented), and a generated list. No member means nobody can sign into it and
RLS keeps every real user out.

**What exists**

- `supabase/migrations/0020_curated_seed.sql` — the curated recipes, global
  rows (`household_id is null`), ids derived from each slug as
  `md5(slug)::uuid` so re-running inserts nothing twice. That id derivation is
  the trick to reuse for the demo household's own ids: a seed migration must be
  re-runnable and must not depend on `gen_random_uuid()`.
- `supabase/migrations/0019_curated_recipes.sql` — `add_curated_recipe`, the
  supported way to put a curated recipe into a household. The demo seed should
  use it (or the same `save_recipe_version` path) rather than writing recipe
  rows by hand.
- `supabase/migrations/0023_account_approvals.sql` — `seed_household(uuid)`,
  which gives a household its default store and catalog. The demo household
  needs those or its generated list will have nowhere to put anything.
- `supabase/migrations/0014_generate_plan_items.sql` — `generate_plan_items`,
  the RPC that builds the list. The seed calls it rather than hand-writing
  `plan_items`.
- `supabase/migrations/0003_plans.sql` — `plans`, `plan_days`, `plan_recipes`,
  `plan_items`, and the `supabase_realtime` publication.
- `supabase/tests/0001_isolation.test.sql` — the cross-household isolation test
  to model P8-02's test on.
- `supabase/seed.sql` — **local stack only**, never pushed. The demo household
  is a **migration**, not a seed file, because the hosted project needs it too.

**Files touched**

- `public/manifest.webmanifest` — `start_url`.
- `src/app/pwa.test.ts` — the manifest already has a test; extend it.
- `supabase/migrations/00XX_demo_household.sql` — **new.**
- `supabase/tests/00XX_demo_household.test.sql` — **new.**

## Goal

- The installed iPhone app opens on the library, on a deploy where `/` is not
  yet the marketing page and on every deploy after.
- A complete, realistic household exists in the database that nobody can sign
  into and no real user can read, holding a planned week and a generated
  shopping list built from content that already exists.

## Non-goals

- Not building the page. `P8-03-04-home-page.md`.
- Not the screenshot script. Same file.
- No new recipe content. The demo draws on the curated set from 0020 — §15 is
  explicit that no new content is invented.
- No member, no auth user, no way in. Not "a demo account with a password" —
  that is a live interactive demo, which §15 rules out as not worth the RLS
  carve-out it needs.
- No RLS exception, no policy that makes the demo readable to anyone. The
  screenshot script reaches it another way (see `P8-03-04`), and that is that
  task's problem to solve.
- No photos on the demo recipes unless the curated recipes already have them.

## Acceptance Criteria

### P8-01

- [ ] Given `public/manifest.webmanifest`, when it is read, then `start_url` is
      `/recipes`, `id` is `/`, and `scope` is `/`.
- [ ] Given the deploy with this change, when the owner **reinstalls** the app
      on the iPhone and launches it, then it opens on the library.
- [ ] Given an **already-installed** app, when it is launched after this
      deploy, then it still opens (iOS may keep the old `start_url` until
      reinstall — record what actually happened on the device, per P0-10a).
- [ ] Given the change, when a deep route like `/plan/2026-09-20/shop` is
      opened inside the installed app, then it stays in the app and does not
      open a browser view — `scope` is unchanged and this must not regress.
- [ ] `src/app/pwa.test.ts` asserts all three manifest values.

### P8-02

- [ ] Given the migration ran, when `households` is queried as `postgres`, then
      "The Sample Kitchen" exists exactly once.
- [ ] Given the demo household, when `household_members` is queried for it,
      then there are **zero** rows.
- [ ] Given any authenticated non-member, when they select from `households`,
      `recipes`, `plans`, `plan_days`, `plan_recipes`, `plan_items`, `stores`
      or `ingredient_catalog`, then **no** demo row is returned.
- [ ] Given `anon`, when it selects from any of those, then no demo row is
      returned.
- [ ] Given the demo household, when its plan is read as `postgres`, then it
      has a `plans` row for one week, seven `plan_days`, several
      `plan_recipes` drawn from the curated set, at least one day toggled off
      with a note (so the screenshot shows that state), and a non-empty
      `plan_items` set produced by `generate_plan_items`.
- [ ] Given the demo household, when its stores and catalog are read, then it
      has the same starter data `seed_household` produces.
- [ ] Given the migration is run twice, when it finishes, then nothing is
      duplicated.
- [ ] Given the demo plan's items, when they are read, then a realistic mix is
      present: some checked, some not, at least two stores if the seed creates
      two, and at least one manual item — a screenshot of an untouched list is
      not what the page should show.
- [ ] `supabase test db` passes, all files.
- [ ] `npm run db:types` run if the migration changes any type (it should not,
      but check).

## Edge Cases

- **null/empty:** a curated recipe with no image is fine; the plan card renders
  without one by design (§12). If the demo week ends up with zero plan items
  because no curated recipe's ingredients match the catalog, that is a broken
  demo — assert a non-empty `plan_items` set in the test rather than trusting
  it.
- **duplicates/idempotency:** derive every demo id from a literal or from
  `md5('…')::uuid` the way 0020 does, and use `on conflict do nothing`. Never
  `gen_random_uuid()` in a seed migration. A second run must be a no-op.
- **concurrency/race:** none; a migration runs once, alone.
- **permissions/visibility:** this is the acceptance criterion that matters
  most. The demo household is real data in the real database; the only thing
  keeping it out of everybody's app is RLS and the absence of a
  `household_members` row. Test it directly, for **every** table the household
  touches, as both `authenticated` (a member of another household) and `anon`.
  Also confirm the library's Basketful filter is unaffected — the demo
  household's **copies** of curated recipes are household rows, not global
  ones, and must not show up in anyone's Basketful list.

## Output / Deliverables

**P8-01**

- `public/manifest.webmanifest`: `"start_url": "/recipes"`. Nothing else
  changes.
- `src/app/pwa.test.ts`: assert `start_url`, `id` and `scope`, with a comment
  saying why each is what it is (the reasons are in §15 and in `index.html`).
- Device verification per P0-10a. Write the result into `docs/TASKS.md` under
  P8-01 — whether an existing install picked up the new `start_url` or needed a
  reinstall. That answer matters for how the owner rolls out the real page.

**P8-02** — one migration:

- Fixed ids: `households.id` from `md5('the-sample-kitchen')::uuid`, plan and
  day ids likewise derived, so the whole thing is idempotent and the screenshot
  script can address it by a known id.
- `insert into households … on conflict do nothing;`
- `perform seed_household(<demo id>);` — but note `seed_household` is
  `security definer` and **revoked from everyone**; a migration runs as
  `postgres` so it can call it directly. Confirm, and if it cannot, inline the
  same starter data with a comment saying why.
- Copy a handful of curated recipes into the demo household using the same path
  `add_curated_recipe` uses (`save_recipe_version` with `p_household_id`), so
  the demo's recipes are ordinary household recipes.
- One `plans` row for a fixed `week_start` (a literal date, not `now()`, so
  every environment's demo looks the same and the screenshots are
  reproducible), seven `plan_days` with one or two toggled off and a note, and
  `plan_recipes` placing meals on most nights plus one or two in Unscheduled.
- `perform generate_plan_items(<plan id>);`
- Check off a few `plan_items` and add one manual item, so the shopping
  screenshot shows a list in use.

**Test checklist** — `supabase/tests/00XX_demo_household.test.sql`:

- [ ] the household exists once and has zero members
- [ ] as an `authenticated` member of another household: zero demo rows from
      each of `households`, `recipes`, `recipe_versions`,
      `recipe_ingredients`, `plans`, `plan_days`, `plan_recipes`,
      `plan_items`, `stores`, `ingredient_catalog`
- [ ] as `anon`: the same
- [ ] as `postgres`: the plan has 7 `plan_days`, ≥ 4 `plan_recipes`, ≥ 1 day
      off with a note, and ≥ 10 `plan_items`
- [ ] at least one `plan_items` row is checked and at least one is manual
- [ ] the demo household's recipes are **not** global (`household_id is not
      null`), so they never appear in the Basketful filter
- [ ] running the migration's body twice changes no row counts

**Rollback notes**

- **P8-01** is one JSON value. Reverting restores `start_url: "/"`. The risk is
  the opposite direction: reverting it **after** the marketing page ships sends
  every installed app to the marketing page. Do not revert it alone once
  `P8-03-04` has landed.
- **P8-02** is a data seed in a household nobody belongs to. Removing it is a
  forward migration deleting rows by the fixed ids. It touches no existing
  household's data and no shared table other than adding rows, so the blast
  radius is the demo household itself.
- If the demo household ever does become visible to real users, the fix is not
  a policy patch — it is deleting the rows. Keep the ids derivable so that
  delete is one statement.

## Implementation notes

- **Two commits**, `P8-01: …` and `P8-02: …`. They are unrelated changes that
  happen to be prerequisites of the same thing.
- P8-01 can ship today. Do it first, get the device check done, and let it sit
  on production while P8-02 is written — that is the whole point of shipping it
  before the route exists.
- Read `0020_curated_seed.sql`'s `do $seed$ … $seed$` block before writing the
  demo migration; it already solves "seed complex nested content
  idempotently from a JSON literal" and the demo seed should look like its
  sibling, not like a new invention.
- A fixed `week_start` means the demo's "this week" label will read as a past
  week when the screenshot script runs. Decide whether the script shifts the
  plan forward before capturing (see `P8-03-04`) or whether the migration uses
  a date far enough out; the migration's job is to be deterministic, so prefer
  a literal and let the script deal with it.
- Do not add the demo household to `supabase/seed.sql`. It is a migration so
  the hosted project has it too; `seed.sql` never runs against the hosted
  project.

## Open questions

- **Which curated recipes.** Pick 5–6 from 0020 that look good together on a
  week and name them in the migration's header comment.
- **The demo week's date.** A literal is required for determinism; whether the
  screenshots need it to read as "This week" is a `P8-03-04` decision. Flag the
  dependency rather than guessing here.
