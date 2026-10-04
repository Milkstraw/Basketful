# #87 — Notice when the live database is behind the code

|                |                                                                                        |
| -------------- | -------------------------------------------------------------------------------------- |
| **Issue**      | [#87](https://github.com/Milkstraw/Grocery-List/issues/87)                             |
| **Spec**       | `PLAN.md` §3 (data model), §9 (conventions)                                            |
| **Migration**  | `0032` (claimed in `supabase/migrations/CLAIMS.md`, which is in PR #105, not yet on `main`) |
| **Depends on** | nothing                                                                                |
| **Blocks**     | every later migration: each one is the first to be checked by this                     |
| **Status**     | Built                                                                                  |

## Context

- **Today:** migrations reach the hosted Supabase project only when the owner
  applies them by hand. Netlify deploys `main` the moment a PR merges, so the
  app can run against a database that lacks the columns and functions it
  calls. The first sign is an error on someone's phone. Production was in
  exactly this state on 2026-10-02 (`0029` and `0031` merged, not applied); the
  owner has since applied them.
- **How migrations are applied** (the issue's open question): **by pasting
  into the Supabase dashboard SQL editor**, as the owner said on #87 on
  2026-10-02. The dashboard does not write `supabase_migrations.schema_migrations`,
  so the check cannot read that table; each migration records its own number
  in a table of ours instead. Recorded as the answer, not assumed.
- **Files touched:**
  - `supabase/migrations/0032_schema_info.sql` — **new.** The `schema_info`
    table, the `record_schema_version(int)` helper, and the first recording.
  - `supabase/tests/0032_schema_info.test.sql` — **new.** pgTAP for the RLS.
  - `src/types/database.ts` — regenerated (`npm run db:types`).
  - `src/lib/migrations/schemaVersion.ts` (+ test) — **new, pure.** The highest
    migration number in a list of file names; whether a migration records its
    own number; whether the database is behind.
  - `src/lib/migrations/schemaVersion.migrations.test.ts` — **new.** Reads the
    real `supabase/migrations/` and fails on a migration that does not record.
  - `vite.config.ts` — defines `__SCHEMA_VERSION__` from the directory.
  - `src/vite-env.d.ts` — declares it.
  - `src/app/useSchemaStatus.ts` (+ test) — **new.** One query on start.
  - `src/app/SchemaBanner.tsx` (+ test) — **new.** The banner.
  - `src/app/schemaDismissed.ts` — **new.** Whether the banner was dismissed.
  - `e2e/schema-banner.spec.ts` — **new.** Current database: no banner; no
    `schema_info`: banner, then Dismiss.
  - `src/app/AppShell.tsx` — renders the banner beside the other two.
  - `CLAUDE.md`, `docs/specs/README.md`, `.claude/commands/work-issue.md` — one
    line each: end every migration with the recording call.
- **Files read for reference:** `src/app/dbStatus.ts`, `src/lib/paused.ts` (a
  paused project is the gate's business, not this banner's),
  `src/features/releases/UpdateBanner.tsx` (the banner's shape),
  `supabase/migrations/0027_admin_system_state.sql` (a table with no client
  write policy).

## Goal

- The app tells the household when the database is older than the code, once,
  without getting in the way, and tells Sentry the same.
- A migration that forgets to record itself fails CI by name.

## Non-goals

- Applying migrations from CI or Netlify (needs the database password there;
  a later step once this proves useful).
- Blocking the app when the database is behind.
- Detecting a gap. `schema_version` is one number, the highest recorded. If
  `0034` is applied and `0033` is not, the database reports 34 and the check
  stays quiet. Migrations are applied in order, as they have always been; this
  catches the common case, "the latest one was never applied".
- Backfilling what `0001`–`0031` did. They predate the recording and are
  trusted: `0032` starts the table at 32, which says "everything through 32".

## Acceptance Criteria

- [x] Given every migration up to N is applied, when the app starts, then no
      banner shows and nothing is reported.
- [x] Given the build expects N and the database reports N−1, when the app
      starts, then the banner shows once per session and one `reportError`
      names both numbers.
- [x] Given the database reports a number higher than the build's, then nothing
      shows.
- [x] Given `schema_info` is missing or unreadable (the migration adding it is
      not applied yet), then the app treats the database as behind and shows
      the banner, without crashing.
- [x] Given a new migration file that does not record its number, then
      `npm test` fails and names the file.
- [x] A pgTAP test covers the table's RLS: `authenticated` can read, nobody but
      migrations can write.
- [x] The owner's check is answered on the issue before the PR opens.

## Edge Cases

- **null/empty:** `schema_info` has no row (cannot happen after `0032`, which
  inserts it) reads as behind, same as a missing table.
- **duplicates/idempotency:** `record_schema_version` is an upsert that keeps
  the larger number, so a migration applied twice, or a lower-numbered one
  applied late, never lowers the version.
- **concurrency/race:** one row, one upsert inside the migration's own
  transaction.
- **permissions/visibility:** `authenticated` has `select` only; `anon` has
  nothing, so the check runs after sign-in (inside `AuthGate`). Nobody can call
  `record_schema_version` from a client: execute is revoked from
  `public`, `anon` and `authenticated`.
- **offline, or any failure that is not about the migrations:** a request that
  never got an answer, a schema cache still loading (`PGRST002`), an expired
  session (`PGRST301`), a timeout (`57014`), too many connections (`53300`) or
  a paused project (`540`) say nothing about the migrations. No banner, no
  report; the check runs again when the app is next in view. Only a missing
  table (`PGRST205`, `42P01`), no permission (`42501`) or no row means behind.
  A paused project is `DatabaseGate`'s to explain, from the queries that fail
  around this one.
- **the owner applies the migration while the app is open:** "behind" is asked
  again on focus and reconnect, so the banner clears when they come back,
  without a reload. The report is not repeated for the same gap.
- **a preview build on an older branch:** the database is ahead, so nothing.
- **a preview of this very PR:** production lacks `0032` until the owner
  applies it, so the preview shows the banner. That is the feature working.

## Output / Deliverables

- **API / DB / UI changes:**
  - `public.schema_info (id boolean primary key default true check (id),
    schema_version int not null, updated_at timestamptz not null default now())`:
    one row, enforced by the `id` check. RLS on, one `select` policy for
    `authenticated`, no write policy, and the grants match.
  - `public.record_schema_version(p_version int)`: the upsert above.
  - A slim dismissible banner in `AppShell`: "The database needs an update.
    Some features may not work until it's applied." with a 48 px **Dismiss**.
  - One `reportError` per session: scope `schema-version`, with `expected` and
    `database` (a number, or `null` when the table was missing).
- **Test checklist:**
  - `supabase/tests/0032_schema_info.test.sql` (pgTAP): the eight criteria below.
  - `schemaVersion.test.ts`: highest number, "ends by recording", behind or not.
  - `schemaVersion.migrations.test.ts`: every real migration records.
  - `useSchemaStatus.test.tsx` and `SchemaBanner.test.tsx`: the first four criteria, with a mocked
    client.
  - `e2e/schema-banner.spec.ts` (iPhone 13) against the local stack.
  - **Named manual check:** on the deploy preview, before `0032` is applied the
    banner shows; after it is applied and the app reloaded, it does not.
- **Rollback notes:** drop the banner and the hook and the check goes quiet.
  The table and helper are harmless to leave. Dropping them means the next
  migration, which calls the helper, fails; so revert the test too.

### pgTAP criteria (`supabase/tests/0032_schema_info.test.sql`)

- [x] Given the migrations are applied, then `schema_info` has exactly one row
      and its version is at least 32.
- [x] Given a second row is inserted as the migration role, then it fails (one
      row only).
- [x] Given `authenticated`, then it can read the row.
- [x] Given `authenticated`, then insert, update and delete each fail with
      `42501`, and the row is unchanged.
- [x] Given `anon`, then reading fails with `42501`.
- [x] Given `authenticated` calls `record_schema_version`, then it fails with
      `42501`.
- [x] Given the migration role records a lower number, then the version does not
      drop; a higher number raises it.
- [x] Given the table, then RLS is on and there is no non-`select` policy.

## Implementation notes

**The recording call.** A migration's last statement is
`select public.record_schema_version(NNNN);`, with its own number. The test
reads the last statement of each file (comments and blank lines ignored) and
compares. It is a function call, not an inline upsert, so there is one thing to
get right and one line to copy.

**Which migrations must record.** Every file except the 29 that exist on
`main` today, by name, in `LEGACY_MIGRATIONS` (`schemaVersion.ts`). A numeric
cut-off would be wrong: the claims for `0028` and `0030` are not built yet, and
a late-built `0030` must be held to the rule like any other.

**A consequence for `0028` (#70) and `0030` (#72).** The recorder exists from
`0032` on. A fresh `supabase db reset` applies files in number order, so a
migration numbered below `0032` that calls it fails with "function does not
exist". The test says so, by name, for any non-legacy migration below `0032`.
Both claims are unbuilt, so they move to the next free numbers when their
builds start. This PR does not renumber them; the claims table and the two
specs are theirs to update.

**The build number.** `vite.config.ts` reads `supabase/migrations/` and takes
the highest `NNNN` of any `.sql` file, legacy or not, so the build's number is
the highest file there. `0032` makes the database report 32, which is why the
legacy files need no recording: the database is "at 32" the moment `0032` is
applied.

**Reading it.** `supabase.from('schema_info').select('schema_version').maybeSingle()`
after sign-in. A current answer is kept for the session (`staleTime: Infinity`);
"behind" and "unknown" are stale at once, so focus and reconnect ask again.
The codes in the edge case above decide behind or unknown; anything not on that
list is unknown, because calling a transient error "behind" would send the
owner to apply a migration that is already there. One `reportError` per
distinct gap per page load, kept in module state (`resetSchemaReports` for
tests).

**Which file names count.** The Supabase CLI applies any `digits_name.sql`. A
`.sql` file in `supabase/migrations/` that is not `NNNN_name.sql` (four digits,
lowercase words and underscores) fails the recording test by name, so one
cannot escape both the rule and the build's number.

**Where it renders.** In `AppShell`, below the update banner, in the same style
(`bg-sand`, `text-[13px]`, `role="status"`). Dismissal lasts until reload; it is
module state, so the banner does not come back when the shell remounts.

## Open questions

- **How are migrations applied today?** Answered: by pasting into the dashboard
  SQL editor (owner, #87, 2026-10-02). The CLI's `schema_migrations` table is
  not used.
- **Is anything behind in production right now?** Answered by the owner: `0029`
  and `0031` are applied.
- **Assumption recorded:** the spec's `schema_info` is a single integer, per
  the issue, and so cannot see a gap in the middle. A table of applied numbers
  would, at the cost of every migration inserting a row and the check comparing
  sets. Not chosen; say if gaps matter.
