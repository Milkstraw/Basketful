# TEST-01 — Make the pgTAP suite hermetic

|                   |                                                        |
| ----------------- | ------------------------------------------------------ |
| **Phase / tasks** | Maintenance — no `docs/TASKS.md` entry yet (see below) |
| **Spec**          | `PLAN.md` §10 (test plan); no product behaviour changes |
| **Depends on**    | the `database` job in `.github/workflows/ci.yml`       |
| **Blocks**        | nothing, but every P7 spec's DB test inherits the problem |
| **Migration**     | none                                                   |
| **Status**        | Partly done: `0004_seed` scoped (`69b3087`); the pollution harness is not built |

## Context

`npm run test:db` passes on a fresh database and **fails on a used one**. On
the machine this was found on, `0004_seed.test.sql` fails 3 of its 6
assertions, because the local database had accumulated three households —
`Home` (the seed), plus `Flannery2` and `Repro Household` from dev and e2e
runs.

That is the wrong way round. A test that passes in CI and fails on the
developer's machine trains people to ignore it, and "it's just my local data"
is indistinguishable from a real regression until someone reads the diff.

**The suite is mostly hermetic already, for a reason worth understanding.**
Most files read under `set local role authenticated` with a JWT claim, so
**RLS does the scoping**: the fixture user sees only the fixture household, and
a hundred households of dev pollution are invisible. That is why 21 of 22 files
pass on a dirty database and only one fails.

The failures are exactly where reads happen **as the superuser**, with RLS
bypassed. Two shapes:

1. **Files that never set a role at all** — `0004_seed.test.sql`,
   `0011_merge_vegetarian.test.sql`, `0021_locked_version_cascades.test.sql`.
2. **Blocks after a `reset role`** — the tail of `0001_isolation`,
   `0002_versions`, `0006_save_recipe_version`, `0010_library`,
   `0018_import_household`, `0019_curated_recipes`, `0023_account_approvals`.

Only `0004_seed` actually breaks today. The other nine are scoped by fixture id
or by `household_id is null` and pass — but they pass by construction, not by
any rule, and nothing stops the next one from being written unscoped.

**What fails, precisely** (`supabase/tests/0004_seed.test.sql`):

| # | Assertion                                     | Why it fails                                                                   |
| - | --------------------------------------------- | ------------------------------------------------------------------------------ |
| 1 | `select name, default_servings from public.households` | no `where` — returns every household on the box              |
| 2 | `select name, position, is_default from public.stores order by position` | `seed_household()` gives every new household a "Grocery store" |
| 6 | `... from public.ingredient_catalog where canonical_name in (...)` | scoped by name but **not** by household; `seed_household()` copies the catalog into each one |

Assertions 3, 4 and 5 pass: 3 filters `where name = 'Winco'`, 4 filters
`where household_id is null`, 5 filters by slug.

The seed household has a fixed id — `11111111-1111-1111-1111-111111111111`,
from `supabase/migrations/0004_seed.sql:4-5` — so every one of the three is
scopeable without weakening what it asserts.

**Files touched**

- `supabase/tests/0004_seed.test.sql` — scope three assertions.
- `scripts/pollute.sql` — **new.** The smallest dirty database that reproduces
  the failure.
- `.github/workflows/ci.yml` — a second `npm run test:db` after applying it.
- `package.json` — a script so the same check runs by hand.
- `docs/specs/README.md`, `docs/TASKS.md` — index rows (see Open questions).

## Goal

- `npm run test:db` passes on a database that has been used, not only on a
  fresh one.
- Hermeticity stops being a convention nobody can check and becomes a property
  CI proves on every push.
- The proof is cheap enough that nobody is tempted to skip it: the whole suite
  runs in about two seconds.

## Non-goals

- **Not making `test:db` reset the database.** `supabase db reset` destroys the
  developer's local dev data — the recipes and plans they are working against.
  A test command that wipes your work is a test command people stop running.
  Hermeticity has to come from the tests, not from scorched earth.
- Not rewriting the 21 files that already pass. Scope what the pollution run
  actually catches, nothing more.
- Not converting the superuser reads to run under a role. Reading as the
  superuser is correct for the things those files assert (the seed migration's
  output, a cascade, global tags) — the fix is scoping the read, not changing
  who performs it.
- No pgTAP helper library, no fixture framework, no per-file `setup()`. The
  files create fixtures inline today and that is fine.
- Not touching any migration or any product behaviour.

## Acceptance Criteria

- [ ] Given a database holding the seed plus two extra households with their
      own stores and catalogs, when `npm run test:db` runs, then all 22 files
      pass.
- [ ] Given a fresh database, when `npm run test:db` runs, then all 22 files
      still pass — the scoping must not have turned an assertion into one that
      passes vacuously.
- [x] Given `0004_seed.test.sql`'s three scoped assertions, when the seed
      household is inspected, then each still asserts what it asserted before:
      one household named `Home` with `default_servings` 4, Winco default and
      Costco second **for that household**, and salt/milk/egg with their
      staple flags and purchase units **in that household's catalog**.
- [ ] Given `scripts/pollute.sql` is applied twice, when `npm run test:db`
      runs, then it still passes — the pollution is idempotent and does not
      itself become a source of flakiness.
- [ ] Given CI, when the `database` job runs, then the suite runs **twice**:
      once clean, once polluted, and both must pass.
- [ ] Given a developer runs the polluted check by hand, when they do, then one
      documented command does it without resetting their database.
- [ ] Given a new test file written unscoped in future, when CI runs, then the
      polluted pass fails — this is the whole point and should be confirmed by
      deliberately writing one bad assertion, watching it fail, and deleting it.
- [x] `npm run lint && npm run typecheck && npm test` still pass (they should be
      untouched).

## Edge Cases

- **null/empty:** an assertion scoped by `household_id = <seed id>` must not
  silently return zero rows if the id ever changes — `results_eq` against an
  empty set fails loudly, which is correct, but check that each rewritten
  assertion really returns rows on a fresh database rather than passing because
  both sides are empty.
- **duplicates/idempotency:** `scripts/pollute.sql` must use fixed ids and
  `on conflict do nothing`, so applying it to an already-polluted database is a
  no-op. A developer will run it more than once.
- **concurrency/race:** none — the pollution is applied between two serial
  suite runs. Note that each test file is `begin … rollback`, so the pollution
  survives the suite and does not need reapplying between files.
- **permissions/visibility:** the pollution runs as `postgres`, so it bypasses
  RLS and can insert households directly rather than going through
  `create_household` (which needs an `auth.users` row and an approval). Do
  **not** weaken any policy to make pollution easier.
  Nothing in this task may relax a test's scoping to make it pass — narrowing
  `where` is the fix; deleting an assertion is not.

## Output / Deliverables

**`supabase/tests/0004_seed.test.sql`** — three assertions scoped to the seed
household's fixed id. Bind it once at the top for readability:

```sql
-- The seed household from 0004_seed.sql. Scoped explicitly because this file
-- reads as the superuser: with no `set local role`, RLS does not filter, so an
-- unscoped read also returns every household a developer has made locally.
\set seed_household '11111111-1111-1111-1111-111111111111'
```

…or repeat the literal if `psql` variables sit badly with how the suite is
invoked — check which, do not assume.

**`scripts/pollute.sql`** — the smallest database that fails if the property
breaks. Two extra households, each with the starter data a real one gets:

```sql
-- TEST-01: what a used database looks like. Applied between the two passes of
-- the pgTAP suite in CI, so an assertion that reads a table without scoping it
-- fails here rather than on somebody's laptop three weeks later.
-- Fixed ids and on-conflict-do-nothing: a developer will run this twice.
insert into public.households (id, name) values
  ('dddddddd-0000-0000-0000-000000000001', 'Pollution One'),
  ('dddddddd-0000-0000-0000-000000000002', 'Pollution Two')
on conflict (id) do nothing;
select public.seed_household('dddddddd-0000-0000-0000-000000000001');
select public.seed_household('dddddddd-0000-0000-0000-000000000002');
```

`seed_household()` is what gives each one a default store and a full catalog
copy — which is exactly what broke assertions 2 and 6, so it is the pollution
that matters. Guard the two `seed_household` calls so a second run does not
duplicate the catalog, or make them conditional on the household being new.

Add a recipe and a plan to one of them only if the polluted pass does not
already fail without them. Start with the two lines above; add more only when
something needs it.

**`package.json`** — one script so the check is runnable by hand:

```
"test:db:dirty": "psql \"$(npx supabase status -o json | ...)\" -f scripts/pollute.sql && npm run test:db"
```

Work out the connection string properly — `supabase start` prints `DB_URL`, and
`supabase status` can emit JSON. If threading it through cleanly is more than a
line or two, hardcode `postgresql://postgres:postgres@127.0.0.1:54322/postgres`
with a comment that it is the CLI's fixed local port, which it is.

**`.github/workflows/ci.yml`** — two steps appended to the existing `database`
job, reusing the container it already started:

```yaml
- run: psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f scripts/pollute.sql
- run: npm run test:db
```

Name the steps so a failure reads clearly — "pgTAP (clean)" and
"pgTAP (used database)" — because which of the two failed is the entire
diagnosis.

**Test checklist**

- [ ] `npm run test:db` on a fresh database: 22 files, 262 tests, pass
- [ ] apply `scripts/pollute.sql`, run again: same result
- [ ] apply it a second time, run again: same result
- [ ] temporarily unscope one assertion in another file (for example
      `0019_curated_recipes`'s recipe count), confirm the polluted pass fails
      and the clean pass does not, then revert it
- [ ] the three rewritten `0004_seed` assertions each return a non-empty result
      on a fresh database

**Rollback notes**

- Nothing here ships to a user. No migration, no product code, no schema
  change; `scripts/pollute.sql` never runs against the hosted project and the
  CI steps run only on a throwaway container.
- Reverting restores a suite that passes in CI and fails locally — the state
  this task exists to end.
- The one way this could bite: if `scripts/pollute.sql` is ever run against a
  real database by hand it would create two junk households. Name the file so
  that is obviously a mistake, and say in its header comment that it is for a
  local throwaway stack only.

## Implementation notes

- **Fix `0004_seed` first, on its own, and confirm it passes on the dirty
  database that is already sitting there.** That is a one-commit,
  immediately-useful change. The pollution harness is the second commit, and it
  is what stops the problem coming back.
- Do not put `pollute.sql` anywhere under `supabase/tests/` — `supabase test db`
  globs that directory and would try to run it as a test file. `scripts/` is
  the right home; the repo already has one.
- The reason the rest of the suite is safe is worth a sentence in
  `PLAN.md` §10 or in a comment at the top of `0004_seed.test.sql`: **reads
  under `set local role authenticated` are scoped by RLS; reads as the
  superuser are not and must scope themselves.** That rule is the whole
  finding, and it is what a reviewer should check on any new DB test — including
  every one the P7 specs ask for, which are full of `reset role` blocks.
- `supabase test db` runs the files in name order and each is `begin … rollback`,
  so the pollution applied before the run is visible to all of them and is not
  undone between files.

## Open questions

- **Where this task lives in `docs/TASKS.md`.** It is not a phase task — it is
  maintenance found while wiring CI. Either a new "Maintenance" section at the
  end, or fold it into P5 as the next free number. A second session is
  currently editing that file (it added P5-10), so the entry and the
  `docs/specs/README.md` index row are **deliberately not written yet** to
  avoid committing somebody else's work-in-progress. Add both once that lands,
  and pick whichever heading the owner prefers.
- **Whether to pollute with recipes and plans too**, not just households with
  starter data. Start minimal; the two-household version reproduces every known
  failure. Add more the first time something slips through.
