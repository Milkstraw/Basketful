# P7-01 / P7-02 — Admin foundation: who is an admin, the audit log, and the account queue

|                   |                                               |
| ----------------- | --------------------------------------------- |
| **Phase / tasks** | P7 — P7-01, P7-02                             |
| **Spec**          | `PLAN.md` §14, §5                             |
| **Depends on**    | nothing                                       |
| **Blocks**        | `P7-03-04-admin-households-recipes.md`, `P7-05-06-admin-screen.md`, `P7-07-signup-notification.md` |
| **Migration**     | 0024                                          |
| **Status**        | Done                                          |

## Context

Approving an account today means opening the Supabase Table Editor on a laptop
and setting `approved_at` by hand (`PLAN.md` §5). It needs a dashboard, it
needs a laptop, and it leaves no trace of who did it or when. §14 is the spec
for replacing that, and this task is its foundation: the two tables and the
helper every later admin RPC calls, plus the four RPCs that drain the queue.

**The rule that shapes everything here.** `household_members.role` is **not**
admin and must not become it: a household owner gaining reach into other
households is exactly what this has to avoid. Admin is a separate table,
`platform_admins`, seeded with the owner in its migration. The client reads its
own row only to decide whether to show the entrance, and that read is
**cosmetic** — every privileged action is a `security definer` RPC that raises
`42501` unless the caller is in `platform_admins`, so bypassing the UI achieves
nothing. This keeps the pattern the rest of the app uses (multi-table writes
through RPC with RLS underneath) and keeps the service-role key out of it,
which a Netlify-function design would not.

**Every write is logged**, in the same transaction as the action so the two
cannot diverge. These writes land in other people's data, and without the log
there is no answer to "when did this recipe appear in our library".

**What exists already**

- `supabase/migrations/0023_account_approvals.sql` — `account_approvals`
  (`user_id` PK, `email`, `approved_at`, `created_at`), filled by the
  `add_pending_approval` trigger on `auth.users`; a select-own RLS policy and
  **no write policy** (approval is the owner's dashboard edit today).
  `create_household` refuses an unapproved caller with `42501`.
- `supabase/tests/0023_account_approvals.test.sql` — the pgTAP shape to copy:
  `begin; create extension if not exists pgtap with schema extensions; select plan(n);`,
  `set local role authenticated;` plus
  `select set_config('request.jwt.claims', '{"sub":"…","role":"authenticated"}', true);`
  to act as a user, `throws_ok(sql, '42501', null, 'message')` for refusals,
  `reset role;`, `select * from finish(); rollback;`.
- Every `security definer` function in the repo sets `search_path = ''` and
  fully qualifies `public.…`. Follow that — it is a security property, not a
  style.
- `revoke execute … from public, anon;` then `grant execute … to authenticated;`
  is the established grant pattern (see `create_household` in 0023).

**Files touched**

- `supabase/migrations/00XX_admin_foundation.sql` — **new**, next free number.
- `supabase/tests/00XX_admin_foundation.test.sql` — **new.**
- `src/types/database.ts` — regenerated (`npm run db:types`).

## Prerequisite: `supabase test db` in CI — **done**

Landed ahead of this task as the `database` job in
`.github/workflows/ci.yml`. Kept here as the record of why.

Verified locally against real Docker: `supabase start -x <every service but
postgres>` then `npm run test:db` runs all 22 files, 262 tests. The one thing
worth knowing is now proven rather than assumed — **`auth.users` works with
`gotrue` excluded**, because the auth schema comes from the database image, so
the pgTAP files that insert users pass without the auth service running.

The reasoning, for whoever changes it: `.github/workflows/ci.yml` runs
`npm run lint`, `npm run typecheck` and `npm test` — and nothing else. Every
pgTAP file in `supabase/tests/` is a local-only check that no push enforces.

That is survivable for the tests written so far, which cover household
isolation on tables whose policies rarely change. It stops being survivable
here: P7 adds a dozen `security definer` functions that write into households
the caller is not a member of, and the **only** thing standing between a
non-admin and other people's data is a `throws_ok(…, '42501', …)` line that CI
never runs. A refactor that drops one guard would go green.

The shape, as built:

- A second job in the existing workflow, running **in parallel** with the
  current one so the fast feedback loop stays fast.
- `supabase start` with every service excluded except the database. The list
  came from `supabase start --help`; re-read it rather than copying a stale
  one if the CLI is upgraded.
- Then `npm run test:db`.
- The Supabase CLI is already a devDependency, so `npm ci` supplies it and
  GitHub's Ubuntu runners already have Docker.

It runs on every push rather than only when `supabase/**` changes: a migration
merged without its test running is exactly the failure this prevents, and path
filters are how that leaks back in.

**One caveat for anyone running it locally.** `0004_seed.test.sql` asserts on
whole unscoped tables (`select name, default_servings from public.households`
with no `where`), so it fails on any database that has been used — three
households from dev and e2e runs is enough. CI is fine because its container is
always fresh. Do not "fix" a local failure by editing the test; either accept
it locally or make the suite hermetic as its own task.

## Goal

- A `platform_admins` table that decides who may act, separate from household
  roles, seeded with the owner.
- An append-only `admin_audit_log` that no admin RPC can skip.
- An `is_platform_admin()` helper every later RPC calls, so the check is
  written once.
- Four RPCs that drain the account queue without opening the dashboard:
  list pending, approve, revoke, reject.
- A `supabase test db` file proving an authenticated non-admin gets nowhere.

## Non-goals

- No UI. `/admin` is `P7-05-06-admin-screen.md`.
- No Netlify function and no service-role key. Everything is an RPC under the
  caller's JWT.
- No household or recipe RPCs — those are `P7-03-04`.
- No notification on sign-up — that is `P7-07`.
- No general multi-tenant admin console. One person operates this; the surface
  stays small and every action it takes is one a migration or a dashboard edit
  already does.
- No update or delete path for `admin_audit_log`, ever.

## Acceptance Criteria

### Tables and helper (P7-01)

- [x] Given the migration ran, when `platform_admins` is inspected, then it has
      `user_id uuid primary key references auth.users(id) on delete cascade`
      and `created_at timestamptz not null default now()`, RLS enabled, and one
      row for the owner.
- [x] Given an authenticated non-admin, when they `select * from platform_admins`,
      then they see **zero** rows (select-own policy), not the admin's row.
- [x] Given an authenticated admin, when they select from `platform_admins`,
      then they see exactly their own row.
- [x] Given any authenticated user, when they insert, update or delete a
      `platform_admins` row, then it is refused.
- [x] Given `admin_audit_log`, when it is inspected, then it has: `id`,
      `actor_user_id`, `action text`, `target_household_id uuid null`,
      `target_user_id uuid null`, `detail jsonb`, `created_at timestamptz`,
      RLS enabled, a select policy for admins only, and **no** insert, update
      or delete policy.
- [x] Given an authenticated non-admin, when they select from
      `admin_audit_log`, then they see zero rows.
- [x] Given `is_platform_admin()`, when called by an admin it returns true, by
      anyone else false, and by `anon` false rather than raising.

### The account queue (P7-02)

- [x] Given a non-admin authenticated caller, when they call any of
      `admin_list_pending`, `admin_approve_account`, `admin_revoke_account`,
      `admin_reject_account`, then each raises SQLSTATE `42501`.
- [x] Given `anon`, when it calls any of the four, then execute is not granted
      and the call fails.
- [x] Given pending accounts, when an admin calls `admin_list_pending()`, then
      it returns `user_id`, `email` and `created_at` for rows with
      `approved_at is null`, **oldest first**, and nothing else.
- [x] Given a pending account, when an admin calls
      `admin_approve_account(user_id)`, then `approved_at` is set and one
      `admin_audit_log` row is written **in the same transaction** with
      `action = 'approve_account'` and that user as the target.
- [x] Given an approved account, when an admin calls
      `admin_revoke_account(user_id)`, then `approved_at` becomes null, the
      account falls back to "waiting for approval" on its next load, and a log
      row is written.
- [x] Given a stray sign-up, when an admin calls
      `admin_reject_account(user_id)`, then both the `account_approvals` row
      and the `auth.users` record are deleted, and a log row survives naming
      the deleted user's id and email.
- [x] Given any of the four succeed, when the transaction is inspected, then
      the action and its log row committed together — a failure in either rolls
      back both.
- [x] `supabase test db` passes, including every existing file.
- [x] `npm run db:types` has been run and `src/types/database.ts` is committed
      with the migration.
- [x] `npm run lint && npm run typecheck && npm test` pass.

## Edge Cases

- **null/empty:** `admin_list_pending()` with nothing pending returns an empty
  set, not null. Approving an already-approved account is a no-op that still
  logs (see idempotency). A `user_id` that does not exist raises `P0002`
  ("account not found") rather than silently doing nothing.
- **duplicates/idempotency:** approve is idempotent on the data — a second
  approve leaves `approved_at` at its first value rather than moving it, so a
  double-tap does not rewrite history. It still writes a log row, because the
  log records attempts. Reject on an already-rejected account raises `P0002`.
  Seeding the owner into `platform_admins` uses `on conflict do nothing` so the
  migration is re-runnable.
- **concurrency/race:** two admins approving at once — `select … for update` on
  the `account_approvals` row, the way `create_household` already locks it, so
  the second waits and sees the first's value.
- **permissions/visibility:** this is the whole point of the task. Every
  function is `security definer` with `search_path = ''`, revoked from `public`
  and `anon`, granted to `authenticated`, and starts with the
  `is_platform_admin()` guard raising `42501`. `admin_reject_account` deletes
  from `auth.users`, which only a definer function owned by a privileged role
  can do — check it works under `supabase test db` and not only in theory.
  Never grant the client direct DML on either new table.

## Output / Deliverables

**DB changes** — one migration, next free number:

```sql
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users (id),
  action text not null,
  target_household_id uuid,
  target_user_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
```

- RLS on both. `platform_admins`: select-own only. `admin_audit_log`: select
  `where public.is_platform_admin()`; no other policy.
- `is_platform_admin()` — `stable`, `security definer`, `search_path = ''`,
  `select exists (select 1 from public.platform_admins a where a.user_id = (select auth.uid()))`.
  Granted to `authenticated`. It must be `security definer` so the RLS policy
  on `platform_admins` does not make it self-referential.
- `admin_log(p_action, p_household, p_user, p_detail)` — an internal helper the
  four RPCs call, not granted to anyone. Writing the log in one place is what
  makes "every write is logged" enforceable.
- The four RPCs, each: guard, act, log, return.

  ```
  admin_list_pending()                    returns table (user_id uuid, email text, created_at timestamptz)
  admin_approve_account(p_user_id uuid)   returns void
  admin_revoke_account(p_user_id uuid)    returns void
  admin_reject_account(p_user_id uuid)    returns void
  ```

- Seed the owner: the id is already in
  `supabase/migrations/0005_household_members.sql` — take it from there rather
  than pasting a literal from somewhere else, and `on conflict do nothing`.

**API / client changes**

- `src/types/database.ts` regenerated. No client code in this task.

**Test checklist** — `supabase/tests/00XX_admin_foundation.test.sql`, pgTAP,
modelled on `0023_account_approvals.test.sql`:

- [x] a non-admin sees zero `platform_admins` rows; an admin sees exactly one
      (their own)
- [x] a non-admin sees zero `admin_audit_log` rows
- [x] insert / update / delete on either table is refused for `authenticated`
- [x] `is_platform_admin()` true for the admin, false for a member, false for
      `anon`
- [x] `throws_ok(… , '42501', …)` for a non-admin on **all four** RPCs
- [x] approve sets `approved_at` and writes one log row with the right action
      and target
- [x] approve twice leaves `approved_at` unchanged
- [x] revoke clears `approved_at` and logs
- [x] reject removes the `account_approvals` row **and** the `auth.users` row,
      and the log row survives with the email in `detail`
- [x] `admin_list_pending()` returns only unapproved rows, oldest first
- [x] a missing `user_id` raises `P0002` on approve, revoke and reject

**Rollback notes**

- The migration is additive: two new tables, one helper, four functions.
  Nothing existing changes shape, so a `down` is `drop function …; drop table
  admin_audit_log; drop table platform_admins;` — but **do not write one**.
  The repo has no down-migration convention and `PLAN.md` does not ask for it;
  reverting means a new forward migration.
- The one irreversible action introduced is `admin_reject_account`, which
  deletes an `auth.users` row. That is deliberate (a stray Google sign-up that
  is never going to be a member) and is why it logs the email in `detail`. It
  is **not** offered for accounts that are already household members — guard
  it: raise `42501` if the target has a `household_members` row, since removing
  a member is `admin_remove_member` in P7-03 and deleting their account is not
  the same act.

## Implementation notes

- **Schema changes only through `supabase/migrations/*.sql`** and the schema is
  never edited in the dashboard (`CLAUDE.md`). Regenerate
  `src/types/database.ts` in the same commit.
- Read `0023_account_approvals.sql` before writing anything; it already solves
  most of the shape (definer functions, `for update` locking, grant pattern,
  the `authenticated`-only surface).
- Keep `admin_log` internal and call it from inside each RPC **before**
  returning, in the same function body — not from a trigger. A trigger would be
  clever and would silently miss the RPCs that do not touch a logged table.
- `action` is a free-text string, not an enum: adding an action in P7-03 should
  not need a type migration. Use verbs matching the RPC name
  (`approve_account`, `revoke_account`, `reject_account`).
- Put every admin function in one migration file. They share a guard and a
  helper; splitting them across files buys nothing and makes the grants harder
  to read.
- `admin_list_pending()` returns a set, so it is `stable`, not `volatile`, and
  needs no log row — reads are not logged in this phase.

## Open questions

- **Should reads be logged?** §14 says "every write is logged" and is silent on
  reads. Assumption: no. It becomes a real question only for §14's "view a
  household read-only" idea, which is explicitly later work.
- **A second admin.** The table supports one, seeded in a migration. Adding
  another is another migration until somebody asks for an RPC. Leave it.
