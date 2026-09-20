# P8-01 / P8-02 — Home page groundwork: the PWA entry point and the demo household

|                   |                                                    |
| ----------------- | -------------------------------------------------- |
| **Phase / tasks** | P8 — P8-01, P8-02                                  |
| **Spec**          | `PLAN.md` §15 ("The installed app must not land here", "Screenshots of a demo household") |
| **Depends on**    | nothing                                            |
| **Migration**     | none (seed.sql only)                               |
| **Blocks**        | `P8-03-04-home-page.md` — both halves              |
| **Status**        | P8-01 built (device check pending); P8-02 built (`db reset` and `test:e2e` runs pending) |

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
ones break visibly instead. So: one household, **"The Sample Kitchen"**, with a
week of `plan_days` and `plan_recipes` drawn from the **curated recipes that
are already global** (so no new content is invented), and a generated list.

**It lives in `supabase/seed.sql`, local stack only — not in a migration.**
This is a deliberate amendment to §15, which says "A migration seeds one
household". The reasoning:

- The only consumer of the demo household is the screenshot script, which runs
  on demand against the local stack and commits static images into
  `public/screenshots/`. Production never reads a single demo row.
- Seeding it into production therefore buys nothing and costs a permanent set
  of rows whose only protection is RLS being right forever. **Zero demo rows in
  production is strictly safer than zero-readable demo rows in production.**
- It also dissolves the access problem. §15 wants the household member-less so
  nobody can sign into it, which leaves the screenshot script with no way in
  either. In `seed.sql` the script can simply have a local dev member, with no
  production surface to carve out.

`supabase/seed.sql` runs on `supabase db reset` and **never** on
`supabase db push`, so nothing here can reach the hosted project by accident.

**The membership trap.** `useHousehold()` in
`src/features/auth/AuthProvider.tsx` reads:

```ts
.from('household_members').select('household_id, role').limit(1).maybeSingle()
```

One row, no ordering. A user who belongs to **two** households gets a
nondeterministic one. So do **not** extend the existing
`dev_join_seed_household` trigger to also join the demo household — the
anonymous dev user that `e2e/` already relies on would start landing in either
household at random and the existing e2e suite would flake. The demo household
gets its own dedicated local user instead.

**What exists**

- `supabase/seed.sql` — local stack only. Holds `dev_join_seed_household`, a
  trigger joining **anonymous** users to the seeded household
  `11111111-1111-1111-1111-111111111111`. The demo household is a sibling of
  this, not an extension of it.
- `supabase/migrations/0020_curated_seed.sql` — the curated recipes, global
  rows (`household_id is null`), ids derived from each slug as
  `md5(slug)::uuid` so re-running inserts nothing twice, seeded from a JSON
  literal inside a `do $seed$ … $seed$` block. That block is the shape to copy.
- `supabase/migrations/0019_curated_recipes.sql` — `add_curated_recipe`, the
  supported way to put a curated recipe into a household.
- `supabase/migrations/0023_account_approvals.sql` — `seed_household(uuid)`,
  which gives a household its default store and catalog. The demo household
  needs those or its generated list will have nowhere to put anything.
- `supabase/migrations/0014_generate_plan_items.sql` — `generate_plan_items`,
  the RPC that builds the list. The seed calls it rather than hand-writing
  `plan_items`.
- `supabase/migrations/0003_plans.sql` — `plans`, `plan_days`, `plan_recipes`,
  `plan_items`.
- `supabase/tests/0001_isolation.test.sql` — the cross-household isolation test
  to model P8-02's test on.

**Files touched**

- `public/manifest.webmanifest` — `start_url`.
- `src/app/pwa.test.ts` — the manifest already has a test; extend it.
- `supabase/seed.sql` — the demo household, its dev member, and its week.
- `supabase/tests/0028_demo_household.test.sql` — **new**, local isolation
  test.
- `PLAN.md` §15 — amend the "a migration seeds one household" sentence.

## Goal

- The installed iPhone app opens on the library, on a deploy where `/` is not
  yet the marketing page and on every deploy after.
- A complete, realistic household exists **on the local stack** holding a
  planned week and a generated shopping list built from content that already
  exists, ready for the screenshot script.
- Production gains no demo data at all.

## Non-goals

- Not building the page. `P8-03-04-home-page.md`.
- Not the screenshot script. Same file.
- No new recipe content. The demo draws on the curated set from 0020 — §15 is
  explicit that no new content is invented.
- **No migration.** No demo rows in the hosted project, by design.
- No RLS exception and no policy change anywhere. The demo household is
  isolated by the same rules every household is.
- No live interactive demo — §15 rules it out as not worth the RLS carve-out it
  needs, and this approach needs none.
- No change to `dev_join_seed_household` or to the household the existing e2e
  suite uses.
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

- [ ] Given `supabase db reset` on the local stack, when it finishes, then
      "The Sample Kitchen" exists exactly once with its own default store and
      the standard ingredient catalog.
- [ ] Given `supabase db push` against the hosted project, when it finishes,
      then **no** demo row exists there — the demo lives only in `seed.sql`.
- [ ] Given the demo household, when its plan is read, then it has a `plans`
      row for one week, seven `plan_days`, several `plan_recipes` drawn from
      the curated set, at least one day toggled off with a note (so the
      screenshot shows that state), and a non-empty `plan_items` set produced
      by `generate_plan_items`.
- [ ] Given the demo plan's items, when they are read, then a realistic mix is
      present: some checked, some not, and at least one manual item — a
      screenshot of an untouched list is not what the page should show.
- [ ] Given the demo household's dedicated dev member, when the screenshot
      script signs in as them, then `useHousehold()` resolves to the demo
      household **deterministically** — that user belongs to exactly one
      household.
- [ ] Given the existing anonymous dev sign-in, when it is used, then it still
      lands in the original seeded household and `npm run test:e2e` passes
      unchanged.
- [ ] Given an authenticated member of the **other** seeded household, when
      they select from `households`, `recipes`, `plans`, `plan_days`,
      `plan_recipes`, `plan_items`, `stores` or `ingredient_catalog`, then no
      demo row is returned.
- [ ] Given `anon`, when it selects from any of those, then no demo row is
      returned.
- [ ] Given `supabase db reset` run twice, when it finishes, then nothing is
      duplicated.
- [ ] Given the demo household's recipes, when they are read, then they are
      **not** global (`household_id is not null`), so they never appear in
      anyone's Basketful filter.
- [ ] `supabase test db` passes, all files.

## Edge Cases

- **null/empty:** a curated recipe with no image is fine; the plan card renders
  without one by design (§12). If the demo week ends up with zero plan items
  because no curated recipe's ingredients match the catalog, that is a broken
  demo — assert a non-empty `plan_items` set rather than trusting it.
- **duplicates/idempotency:** derive every demo id from a literal or from
  `md5('…')::uuid` the way 0020 does, and use `on conflict do nothing`. Never
  `gen_random_uuid()` in a seed. `supabase db reset` drops everything first, so
  idempotency matters less here than in a migration — write it idempotent
  anyway, because the block may get run by hand.
- **concurrency/race:** none; the seed runs once, alone, after the migrations.
- **permissions/visibility:** the demo household is a normal household with a
  normal member, isolated by the same RLS as every other. Test it against the
  other seeded household and against `anon` for every table it touches. The
  production question is answered structurally — the rows do not exist there —
  but the local isolation test still earns its place: it is what proves nothing
  in the demo seed accidentally writes a **global** row that every real
  household would then see.
- **The two-household trap:** the demo member must belong to exactly one
  household. Assert it.

## Output / Deliverables

**P8-01**

- `public/manifest.webmanifest`: `"start_url": "/recipes"`. Nothing else
  changes.
- `src/app/pwa.test.ts`: assert `start_url`, `id` and `scope`, with a comment
  saying why each is what it is (the reasons are in §15 and in `index.html`).
- Device verification per P0-10a. Write the result into `docs/TASKS.md` under
  P8-01 — whether an existing install picked up the new `start_url` or needed a
  reinstall. That answer matters for how the owner rolls out the real page.

**P8-02** — an addition to `supabase/seed.sql`:

- Fixed ids: `households.id` from `md5('the-sample-kitchen')::uuid`, plan and
  day ids likewise derived, so the script can address them by a known id.
- `insert into households … on conflict do nothing;`
- `select public.seed_household(<demo id>);` for the default store and catalog.
  `seed.sql` runs as `postgres`, so the revoked grants are not in the way.
- A dedicated local dev user inserted into `auth.users` with a fixed id and a
  known password, and **one** `household_members` row joining them to the demo
  household. This user exists only on the local stack; the script signs in as
  them with `signInWithPassword`. Do not reuse the anonymous test sign-in.
- Copy a handful of curated recipes into the demo household using the same path
  `add_curated_recipe` uses, so the demo's recipes are ordinary household
  recipes.
- One `plans` row for a fixed `week_start` (a literal date, not `now()`, so
  every environment's demo looks the same and the screenshots are
  reproducible), seven `plan_days` with one or two toggled off and a note, and
  `plan_recipes` placing meals on most nights plus one or two in Unscheduled.
- `select public.generate_plan_items(<plan id>);`
- Check off a few `plan_items` and add one manual item, so the shopping
  screenshot shows a list in use.

**`PLAN.md` §15** — amend one sentence. "A migration seeds one household, 'The
Sample Kitchen'…" becomes the seed-file version, with the reasoning kept short:
production never reads it, so it does not belong there.

**Test checklist** — `supabase/tests/0028_demo_household.test.sql`:

- [ ] the demo household exists once and its dev member belongs to exactly one
      household
- [ ] as an `authenticated` member of the other seeded household: zero demo
      rows from each of `households`, `recipes`, `recipe_versions`,
      `recipe_ingredients`, `plans`, `plan_days`, `plan_recipes`,
      `plan_items`, `stores`, `ingredient_catalog`
- [ ] as `anon`: the same
- [ ] the plan has 7 `plan_days`, ≥ 4 `plan_recipes`, ≥ 1 day off with a note,
      and ≥ 10 `plan_items`
- [ ] at least one `plan_items` row is checked and at least one is manual
- [ ] the demo household's recipes are **not** global
- [ ] re-running the seed block changes no row counts

Note: `supabase test db` runs against the local stack after migrations **and**
`seed.sql`, so a test file can see the demo household. Confirm that is true of
the current setup before writing the test; if the test harness resets without
the seed, assert what is assertable and move the rest into the script's own
pre-flight check.

**Rollback notes**

- **P8-01** is one JSON value. Reverting restores `start_url: "/"`. The risk is
  the opposite direction: reverting it **after** the marketing page ships sends
  every installed app to the marketing page. Do not revert it alone once
  `P8-03-04` has landed.
- **P8-02** touches only `supabase/seed.sql`, which never runs against the
  hosted project. Reverting it is deleting the block; the next `supabase db
  reset` is the cleanup. Blast radius: one developer's local database.
- This is the main reason for the §15 amendment — the rollback for a seed file
  is "delete the lines", where the rollback for a production migration is a
  forward migration deleting rows from a live database.

## Implementation notes

- **Two commits**, `P8-01: …` and `P8-02: …`. They are unrelated changes that
  happen to be prerequisites of the same thing.
- P8-01 can ship today. Do it first, get the device check done, and let it sit
  on production while P8-02 is written — that is the whole point of shipping it
  before the route exists.
- Read `0020_curated_seed.sql`'s `do $seed$ … $seed$` block before writing the
  demo seed; it already solves "seed complex nested content idempotently from a
  JSON literal" and the demo seed should look like its sibling.
- Inserting a password-authenticated user into `auth.users` by hand needs the
  right `encrypted_password` (bcrypt) and the columns Supabase expects
  (`aud`, `role`, `email_confirmed_at`, `instance_id`). Look at what
  `supabase db reset` produces for a real signup rather than guessing, and keep
  the credential obviously fake (`demo@localhost`) so nobody mistakes it for a
  real account.
- A fixed `week_start` means the demo's "this week" label will read as a past
  week when the script runs. `P8-03-04` decides whether the script shifts it
  before capturing; the seed's job is to be deterministic, so use a literal.
- The demo household will also need an `account_approvals` row with
  `approved_at` set, or its dev user hits the waiting-for-approval screen
  (migration 0023's trigger creates the row pending). Check this — it is the
  kind of thing that surfaces only when the script first tries to sign in.

## Decisions made while building P8-02

- `generate_plan_items(plan_id, items jsonb)` takes rows computed by
  `lib/ingredients/merge.ts`, not just a plan id. The seed builds the same shape
  in SQL (summed by catalog name and unit), calls the RPC with it, and maps the
  ingredients the starter catalog does not know to an aisle inline.
- Recipes are copied with direct inserts under `md5()` ids, not
  `add_curated_recipe`: that function mints random ids and reads `auth.uid()`,
  which is null when the seed runs as `postgres`.
- The plan is `status = 'shopping'` so shopping mode has a list to show.
- Existing DB tests that read every household, store or plan as `postgres`
  (`0004`, `0009`) now filter to their own household, because the seed adds a
  second one.
- Chosen recipes: chicken sheet-pan, black bean tacos, beef chili, teriyaki
  salmon bowls, chickpea curry, sausage pasta (named in the seed header).

## Open questions

- **Which curated recipes.** Pick 5–6 from 0020 that look good together on a
  week and name them in the seed's header comment.
- **The demo week's date.** A literal is required for determinism; whether the
  screenshots need it to read as "This week" is a `P8-03-04` decision. Flag the
  dependency rather than guessing here.
