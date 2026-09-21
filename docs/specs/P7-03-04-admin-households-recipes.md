# P7-03 / P7-04 — Admin RPCs: placing people in households, moving recipes between them

|                   |                                            |
| ----------------- | ------------------------------------------ |
| **Phase / tasks** | P7 — P7-03, P7-04                          |
| **Spec**          | `PLAN.md` §14 items 2 and 3, §5, §4.6      |
| **Depends on**    | `P7-01-02-admin-foundation.md` — needs `is_platform_admin()` and the audit-log helper |
| **Blocks**        | `P7-05-06-admin-screen.md`                 |
| **Migration**     | 0025                                       |
| **Status**        | Done                                       |

## Context

Two gaps in §5 close here, and one hand-written migration stops being the way
to do a routine thing.

**Households.** §5 calls "adding an approved user to an existing household"
later work, and creating a household for somebody means making them do it
themselves. An admin should be able to do both, and an admin-made household
must be **identical** to a self-made one — same default store, same catalog —
which means reusing `seed_household()` rather than writing the starter data a
second time.

**Recipes.** Putting a recipe into somebody's library today means writing a
migration by hand, the way
`supabase/migrations/2026-09-19-mediterranean-chicken-quinoa-bowl.sql` did.
§14 names two shapes:

- **Copy into a household** — the recipe and its ingredients written into a
  target household as a new recipe with its own original version. The copy is
  theirs to edit and the source is untouched. This is `save_recipe_version`'s
  job with the target household supplied instead of the caller's.
- **Promote to curated** — a **copy** gets `household_id` null and joins the
  global set every household already reaches through the library's "Basketful"
  filter and "Add to our library" (P3-09). Demote reverses it. Promote copies
  rather than moves, so the household that wrote it keeps its own.

Never copy a variant of a locked original, and never copy across without naming
the source household in the audit log.

**What exists already, and is the model for all of this**

- `supabase/migrations/0019_curated_recipes.sql` — `add_curated_recipe`, which
  is the exact shape P7-04's copy wants, read the other way round. Note how it
  builds `p_version` with `to_jsonb(v_version)` and `p_ingredients` with a
  `jsonb_agg(to_jsonb(i) order by i.position)`, and that `save_recipe_version`
  "reads only the keys it knows from each object". Note also that it is
  `security invoker` on purpose, because every write goes through the
  household's own RLS policies. **The admin version cannot be** — the admin is
  not a member of the target — so it is `security definer` and the guard
  replaces RLS as the thing that says no.
- `supabase/migrations/0006_save_recipe_version.sql` — takes `p_household_id`,
  which is the parameter this whole task turns on. Its SQLSTATEs: `BF409`
  stale, `42501` not editable, `22023` malformed, `P0002` not found.
- `supabase/migrations/0023_account_approvals.sql` — `seed_household(uuid)` and
  `create_household(text)`. `seed_household` is revoked from everyone and
  called only from definer functions; `admin_create_household_for` calls it the
  same way.
- `supabase/migrations/0021_locked_version_cascades.sql` and the
  locked-original trigger from `0002_recipes.sql` — what "locked original"
  means.
- `supabase/tests/0019_curated_recipes.test.sql` — the pgTAP patterns for
  asserting a copy is editable and a global row is not writable.

**Files touched**

- `supabase/migrations/00XX_admin_households_recipes.sql` — **new**, next free
  number after P7-01's migration.
- `supabase/tests/00XX_admin_households_recipes.test.sql` — **new.**
- `src/types/database.ts` — regenerated.

## Goal

- An admin can add an approved user to an existing household, create a
  household for someone, change a member's role, and remove a member — without
  touching the dashboard, and with every action logged.
- An admin-created household is byte-for-byte the same starting point as a
  self-created one.
- Removing a member leaves the household's data alone. It is not a delete.
- An admin can copy a recipe into a household, where it is that household's to
  edit, with the source unchanged.
- An admin can promote a copy of a recipe to the curated set and demote it
  again, without the source household losing its own.
- Every one of these refuses a non-admin with `42501` and writes an audit row
  in the same transaction.

## Non-goals

- No UI. That is `P7-05-06-admin-screen.md`.
- **No household deletion.** §14 lists it last and behind a typed
  confirmation, because it is the only irreversible thing in the portal. Not in
  this task.
- No "view a household read-only" — §14 lists it as a later idea and it is the
  one feature that reads private data for a reason other than an action the
  owner asked for.
- No managing the curated set as a list (reorder, curate, bulk) — §14's later
  idea. Promote and demote one recipe at a time is the whole surface here.
- No copying a recipe's **variants**. Globals have no variants (0019), and a
  copy starts life as an original. A variant of a locked original is refused
  outright.
- No cross-household recipe linking or "shared library" — a `PLAN.md` "Later"
  item.

## Acceptance Criteria

### Membership (P7-03)

- [x] Given a non-admin authenticated caller, when they call
      `admin_add_member`, `admin_create_household_for`, `admin_set_role` or
      `admin_remove_member`, then each raises `42501`.
- [x] Given an approved user with no household, when an admin calls
      `admin_add_member(user_id, household_id, 'member')`, then a
      `household_members` row exists and one audit row names both targets.
- [x] Given a user who is **not** approved, when an admin calls
      `admin_add_member`, then it raises `42501` — approval is still the gate
      §5 describes, and the admin's own approval RPC is how it is granted.
- [x] Given a user already in a household, when an admin calls
      `admin_add_member` for a different household, then it raises `BF409`
      ("already in a household"), matching `create_household`'s rule that an
      account has one household.
- [x] Given an approved user with no household, when an admin calls
      `admin_create_household_for(user_id, name)`, then a household exists with
      that user as `owner`, **and** its default store and ingredient catalog
      are identical to what `create_household` produces.
- [x] Given a member, when an admin calls `admin_set_role(user_id,
      household_id, 'owner')`, then the role changes and is logged; an invalid
      role raises `22023`.
- [x] Given a household with recipes, plans and a catalog, when an admin calls
      `admin_remove_member(user_id, household_id)`, then the membership row is
      gone and **no recipe, plan, store or catalog row was deleted**.
- [x] Given the last member of a household, when an admin removes them, then
      the household still exists with its data and no member. It is not an
      error: the data is still there for whoever is added next.

### Recipes (P7-04)

- [x] Given a non-admin, when they call `admin_copy_recipe`,
      `admin_promote_recipe` or `admin_demote_recipe`, then each raises `42501`.
- [x] Given a recipe in household A, when an admin calls
      `admin_copy_recipe(recipe_id, B)`, then household B has a new recipe with
      its own `original` version and the same ingredients in the same order.
- [x] Given the copied recipe was **manual** at its source (no `source_url`),
      when a member of B opens it, then they can edit the original directly —
      which requires `created_by` to name somebody in B, not the admin (see
      Implementation notes).
- [x] Given the copied recipe was **imported** at its source, when a member of
      B opens it, then the original is locked and editing produces a variant —
      exactly how that household's own imports already behave. This is correct,
      not a defect.
- [x] Given the same copy, when household A's recipe, its versions and its
      ingredients are compared before and after, then they are identical —
      including `updated_at`.
- [x] Given a recipe whose requested version is a **variant of a locked
      original**, when an admin calls `admin_copy_recipe`, then it raises
      `42501` and nothing is written.
- [x] Given a copy into B, when the audit row is read, then it names the
      **source household** as well as the target.
- [x] Given a household recipe, when an admin calls
      `admin_promote_recipe(recipe_id)`, then a **new** row with
      `household_id is null` exists carrying the recipe, its original and its
      ingredients; the source household still has its own copy unchanged.
- [x] Given a promoted recipe, when an unrelated household loads the library
      with the "Basketful" filter, then the promoted recipe is listed and "Add
      to our library" copies it (the existing P3-09 path, unchanged).
- [x] Given a promoted recipe, when an admin calls
      `admin_demote_recipe(recipe_id)`, then the global row is gone and no
      household's own copy is affected.
- [x] Given a demote of a recipe some household already copied via "Add to our
      library", then that household's copy survives — the copy is not linked
      back (0019).
- [x] `supabase test db` passes, all files.
- [x] `npm run db:types` run, `src/types/database.ts` committed with the
      migration.

## Edge Cases

- **null/empty:** an empty household name falls back to the same default
  `create_household` uses (`coalesce(nullif(btrim(p_name), ''), 'Home')`) —
  reuse, do not re-decide. A recipe with zero ingredients copies as a recipe
  with zero ingredients. A missing `recipe_id`, `user_id` or `household_id`
  raises `P0002`.
- **duplicates/idempotency:** `admin_add_member` for a membership that already
  exists is a no-op that still logs. `admin_promote_recipe` called twice
  creates **two** global rows unless guarded — guard it: refuse with `BF409` if
  a global row already exists that was promoted from this recipe, which means
  the promoted copy has to record its source. Store the source recipe id in the
  audit detail **and** decide whether a column is needed (see Open questions).
  `admin_copy_recipe` twice into the same household deliberately creates two
  copies — a copy is a normal recipe and the household can delete one.
- **concurrency/race:** two admins acting on the same account — lock the
  `account_approvals` / `household_members` row with `for update` as
  `create_household` does. Two promotes of the same recipe race on the
  duplicate guard; the lock and the guard must be in the same transaction.
- **permissions/visibility:** these functions write into households the caller
  is not a member of, so RLS cannot be the thing that protects them —
  `is_platform_admin()` is. Every function: `security definer`,
  `set search_path = ''`, revoked from `public` and `anon`, granted to
  `authenticated`, guard on the first line. A copied recipe must land with the
  target household's id on **every** row it writes (recipe, version,
  ingredients, tags) or RLS will hide it from its new owners — assert this in
  the test by reading it back as a member of the target.
  `admin_remove_member` must never cascade into household data; check the
  foreign keys on `household_members` before assuming.

## Output / Deliverables

**DB changes** — one migration:

```
admin_add_member(p_user_id uuid, p_household_id uuid, p_role text)        returns void
admin_create_household_for(p_user_id uuid, p_name text)                   returns uuid
admin_set_role(p_user_id uuid, p_household_id uuid, p_role text)          returns void
admin_remove_member(p_user_id uuid, p_household_id uuid)                  returns void
admin_copy_recipe(p_recipe_id uuid, p_target_household_id uuid)           returns uuid
admin_promote_recipe(p_recipe_id uuid)                                    returns uuid
admin_demote_recipe(p_recipe_id uuid)                                     returns void
```

Each one: `is_platform_admin()` guard raising `42501`; the action; the
`admin_log(...)` call from P7-01; return.

`admin_copy_recipe` and `admin_promote_recipe` share their body — copying a
recipe into a household id, where promote passes `null`. Write **one** internal
function that takes a nullable target and have both call it. That is one place
for the locked-variant refusal, one place for the ingredient ordering, and one
place to get `save_recipe_version`'s parameter shape right.

**API / client changes**

- `src/types/database.ts` regenerated. No client code in this task.

**Test checklist** — `supabase/tests/00XX_admin_households_recipes.test.sql`:

- [x] `throws_ok(…, '42501', …)` for a non-admin on all **seven** RPCs
- [x] `admin_create_household_for` produces the same store and catalog as
      `create_household` — compare the two sets directly in SQL, do not
      hand-list the expected rows
- [x] `admin_add_member` on an unapproved user raises `42501`
- [x] `admin_add_member` on a user who already has a household raises `BF409`
- [x] `admin_remove_member` deletes the membership and **zero** recipes, plans,
      stores or catalog rows (count before and after)
- [x] `admin_set_role` with a bad role raises `22023`
- [x] a copy of a **manual** recipe into B is readable and updatable by a
      member of B, and its `created_by` is a member of B rather than the admin
- [x] a copy of an **imported** recipe into B lands with `is_locked` true and
      refuses a direct update, while `save_recipe_version` still accepts a
      variant of it from a member of B
- [x] the source recipe, version and ingredient rows are identical after a copy
      (compare `to_jsonb` of the rows before and after, `updated_at` included)
- [x] copying a variant of a locked original raises `42501` and writes nothing
- [x] the audit row for a copy names the source household
- [x] promote creates a `household_id is null` row readable by an unrelated
      authenticated user; the source household's row is untouched
- [x] a second promote of the same recipe raises `BF409`
- [x] demote removes the global row and leaves every household copy alone

**Rollback notes**

- Additive migration: seven functions, no table changes (unless the promote
  guard needs a column — see Open questions). Reverting means a forward
  migration dropping them.
- **The data these functions write is not rolled back by dropping them.** A
  recipe copied into a household is that household's recipe; a promoted recipe
  is visible to everyone. Both are undone by the portal's own actions (the
  household deletes its copy, `admin_demote_recipe` removes the global), which
  is why demote exists. The audit log keeps the record either way.
- `admin_remove_member` is the only one that removes anything, and it removes
  one row that `admin_add_member` can put back.

## Implementation notes

- **Two traps in `save_recipe_version` that decide whether the copy is usable.**
  Both were found by reading it rather than by running it; check them first.

  1. **`created_by` is `auth.uid()`** ([0006:54, 68](../../supabase/migrations/0006_save_recipe_version.sql)).
     An admin-made copy is therefore authored by the **admin**, and
     `version_editable` (0019) requires `kind = 'variant' or created_by =
     auth.uid()` — so nobody in the target household could edit the original
     they were just given. Fix it in `admin_copy_recipe` with one `update
     public.recipe_versions set created_by = <an owner of the target household>`
     after the call. Adding a `p_created_by` parameter to
     `save_recipe_version` would also work and is a bigger blast radius for no
     gain; prefer the update, and comment why it is there.
  2. **`is_locked` is `(p_recipe ->> 'source_url') is not null`**
     ([0006:68](../../supabase/migrations/0006_save_recipe_version.sql)). Copying
     an **imported** recipe lands a locked original, which 0002's trigger
     refuses to update. Do not work around this: it is the same rule the
     household's own imports live under, and the target edits by making a
     variant. Carry `source_url` so provenance survives, and let the lock
     follow.

- **The definer wrapper is what makes any of this possible, and it is
  load-bearing.** `save_recipe_version` is `security invoker`, and 0019's
  comment says a caller who is not a member of the target "fails the recipes
  insert" — which is precisely what admin copy must not do. It works because a
  `security definer` function runs as its owner, and a table owner bypasses RLS
  unless the table is declared `force row level security`. No table in this
  repo is. **If one ever is, every admin write breaks with an error that will
  not obviously point back here** — so say so in a comment on the admin
  function, and add a DB test asserting an admin can write into a household it
  is not a member of, which is the behaviour that would silently regress.

- **Read `add_curated_recipe` in 0019 first.** It is 40 lines and it is
  essentially this task, written for the caller instead of for an admin. The
  differences to get right: `security definer` instead of invoker, the guard
  instead of RLS, a nullable target household, and the locked-variant refusal.
- `save_recipe_version` takes `p_household_id`. That is the entire mechanism —
  do not write inserts by hand. Multi-table writes go through RPC
  (`CLAUDE.md`), and `save_recipe_version` is the RPC.
- Copy the **original** version, not the caller's view preference. An admin has
  no view preference in somebody else's household, and a copy starts as an
  original.
- Tags: `add_curated_recipe` passes them through as
  `jsonb_build_object('tag_id', …, 'source', …, 'is_suppressed', …)`. Tags are
  global, so they copy across households unchanged. Custom "Other" tags are
  household-scoped — check `0007_save_recipe_tags.sql` and decide: either skip
  a tag the target household cannot see, or copy it. Skipping is the lazy
  correct answer; say which was done in the commit message.
- Images: `recipes.image_path` points into the `recipe-images` bucket with
  path-prefix RLS (migration 0003). A copied row carrying the source's
  `image_path` would give the target a path it cannot read. Either null the
  image on copy or copy the object — **null it** and note it, because copying
  storage objects from SQL is not a thing this migration should be doing.
- One migration file for all seven functions, same reasoning as P7-01.

## Open questions

- **How promote detects a duplicate.** Either a nullable
  `promoted_from_recipe_id` column on `recipes`, or a uniqueness check against
  the audit log. The column is cleaner and makes demote exact; the audit-log
  check adds no schema. Default to the column unless the owner objects, and say
  so in the commit message.
- **Custom household tags on a copy** — skip or copy (see notes above).
- **Whether `admin_add_member` should also approve** an unapproved account
  rather than refusing. Refusing keeps one gate; approving in passing is
  convenient and hides a decision. Default: refuse, and let the admin approve
  first from the same screen.
