# P7-05 / P7-06 — The `/admin` screen and the system-state panel

|                   |                                                   |
| ----------------- | ------------------------------------------------- |
| **Phase / tasks** | P7 — P7-05, P7-06                                 |
| **Spec**          | `PLAN.md` §14 ("Where it lives", item 4), §12     |
| **Depends on**    | `P7-01-02-admin-foundation.md`, `P7-03-04-admin-households-recipes.md` — every action on this screen is one of their RPCs |
| **Blocks**        | nothing                                           |
| **Migration**     | 0026 (P7-05), 0027 (P7-06)                        |
| **Status**        | Done                                              |

## Context

P7-01 to P7-04 build the whole privileged surface as RPCs. This task is the one
screen that calls them, plus the read-only panel that answers "is anything
wrong".

**Where it lives.** `/admin`, reached from a Settings row that appears only for
an admin. **Not a fifth tab**: the nav is four tabs by §12, and this is not a
daily screen.

**The client check is cosmetic.** The client reads its own `platform_admins`
row to decide whether to show the entrance. That is a UI convenience, not a
security boundary — every action is an RPC that raises `42501` for a
non-admin, so bypassing the UI achieves nothing. Write the screen as if the
check did not exist and it would still be safe; then add the check so the row
does not appear for everyone.

**What the panel shows** (§14 item 4): counts of households, members, recipes
and imports this week, and when the keep-alive last ran (P0-11), because a
paused project and a broken refresh look identical from the outside.

**What it deliberately does not show.** §14 item 4 also asked for the newest
failed import with its URL and the reason its extractor gave. That line is
**dropped from this task** and moved to §14's later ideas, beside the
"import failures as a list" entry it is really a smaller version of. Nothing
durable records a failed import today — `logEvent` writes to the Netlify
function log, which SQL cannot read — so the line costs a new table written
from the import function on every failure. The WP Recipe Maker quirks were
found by complaint and that worked. Build the list properly when a broken
domain actually costs something, not a one-row preview of it now.

The unexpected-sign-out reports of P6-01 are out for the same reason: they go
to Sentry and the console, not to Postgres. Revisit once P6 has landed and the
owner has said where those reports should live.

**What exists already**

- `src/app/pages.tsx` — `SettingsPage`, a stack of sections in a
  `flex flex-col gap-5` with `data-motion-group`. The admin row is one more
  section, rendered conditionally.
- `src/features/settings/CatalogSection.tsx` + `.test.tsx` — the pattern for a
  section whose data is not fetched until it is opened (P5-05), and the test
  harness pattern (`vi.mock` of the api module, `vi.hoisted` state).
- `src/features/auth/AuthProvider.tsx` — `useHousehold`, `useApproval`: the
  shape to copy for a `usePlatformAdmin()` hook.
- `src/App.tsx` — routes; `/admin` goes inside `AuthGate` and inside `AppShell`
  (it is a pushed page with a back button, not a full-screen errand).
- `src/features/recipes/LibraryPage.tsx` — the search + filter + grid block
  (possibly already extracted by `P5-07-add-to-day-screen.md`); the recipe
  picker here should reuse it rather than growing a second one.
- §12 tokens: card 24 px radius / 18 px padding, pill button 52 px, chips,
  segmented control, 48 px minimum tap target, Lucide icons, **no emoji**.

**Files touched**

- `src/features/admin/AdminPage.tsx` — **new.**
- `src/features/admin/AdminPage.test.tsx` — **new.**
- `src/features/admin/adminApi.ts` — **new.** Hooks over the P7 RPCs.
- `src/features/admin/AdminSection.tsx` — **new.** The Settings row.
- `src/App.tsx` — the `/admin` route.
- `src/app/pages.tsx` — render the Settings row.
- `supabase/migrations/00XX_admin_system_state.sql` — **new.** The heartbeat
  table and one RPC for the panel (P7-06).
- `supabase/tests/00XX_admin_system_state.test.sql` — **new.**
- `netlify/functions/keepalive.mts` — one upsert on its success path.
- `netlify/tests/keepalive.test.ts` — **new**, if there is none.
- `src/types/database.ts` — regenerated.

## Goal

- One screen at `/admin` with four areas: the pending-account queue, household
  membership, a recipe picker with copy and promote, and the audit log.
- A Settings row that leads there and appears only for an admin.
- A non-admin who types `/admin` directly gets the not-found redirect, and an
  admin-shaped request from a non-admin gets `42501` from the database anyway.
- A system-state panel that renders from **one** RPC and reads nothing a
  non-admin could read.

## Non-goals

- No new privileged logic in the client. If the screen needs something the RPCs
  do not offer, that is a change to P7-01–P7-04, not a query written here.
- No service-role key, no Netlify function. §14 is explicit about why.
- Not a fifth nav tab.
- No import failures at all — neither the list (§14's later idea) nor the
  newest-one preview (see Context for why it was dropped).
- No P6-01 sign-out reports.
- No read-only household viewer (§14's later idea).
- No household deletion (§14's last idea, and not built in P7-03-04).
- No charts. Counts as text.

## Acceptance Criteria

### The screen (P7-05)

- [x] Given an admin on Settings, when the page renders, then an "Admin" row is
      visible and leads to `/admin`.
- [x] Given a non-admin on Settings, when the page renders, then no admin row
      appears and no admin query is fired.
- [x] Given a non-admin who navigates to `/admin` directly, when it loads, then
      they get the app's not-found redirect and no admin RPC is called.
- [x] Given an admin at `/admin`, when the queue renders, then pending accounts
      are listed oldest first with email and sign-up time, from
      `admin_list_pending()`.
- [x] Given a pending account, when the admin taps Approve, then
      `admin_approve_account` runs, the row leaves the queue, and the list
      refetches — not an optimistic removal that lies if the call fails.
- [x] Given an approved account, when the admin taps Revoke, then
      `admin_revoke_account` runs and the account returns to the queue.
- [x] Given a pending account, when the admin taps Reject, then a confirmation
      is required before `admin_reject_account` runs, because it deletes an
      account.
- [x] Given the membership area, when the admin picks a user and a household,
      then `admin_add_member` runs; "Create a household for this person" runs
      `admin_create_household_for`; the role control runs `admin_set_role`; and
      Remove runs `admin_remove_member` behind a confirmation.
- [x] Given the recipe picker, when the admin picks a recipe and a target
      household, then `admin_copy_recipe` runs and a success message names the
      target.
- [x] Given a recipe, when the admin taps Promote, then `admin_promote_recipe`
      runs; a promoted recipe offers Demote instead.
- [x] Given any action fails, when the error returns, then the screen shows the
      reason rather than a generic line — `42501` in particular reads as "not
      permitted", not "try again".
- [x] Given the audit log area, when it renders, then rows are newest first
      with actor, action, target and time, and it loads a bounded page (not the
      whole table).
- [ ] Given the screen at 390 px, when it renders, then every control is at
      least 48 px, icons are Lucide, there are no emoji, and §12's tokens are
      used for cards, pills and chips. **Written to satisfy this** (every
      control is `h-12` or the 52 px pill, icons are Lucide, no emoji, cards
      are `rounded-card bg-surface p-5`) but **not seen rendered**: the
      dev-only "Sign in as local test user" button produced no session in the
      browser pane, so /admin could not be reached to look at. Left unticked
      for whoever can open it.
- [x] Given a slow network, when the screen loads, then each area has its own
      loading and empty state (§12, and P3-08's audit).

### The panel (P7-06)

- [x] Given an admin, when the panel renders, then it shows counts of
      households, members, recipes, and imports this week, and when the
      keep-alive last ran.
- [x] Given the panel, when it loads, then it makes **one** RPC call, not five
      queries.
- [x] Given a non-admin calling that RPC directly, then it raises `42501`.
- [x] Given `keepalive` has never run, when the panel renders, then it says so
      rather than rendering an empty timestamp.
- [x] Given the keep-alive last ran more than 3 days ago, when the panel
      renders, then that is visibly marked — a stale heartbeat is the whole
      reason the line exists.
- [x] Given the keep-alive function runs, when it finishes a successful check,
      then `system_heartbeat` carries its timestamp; a failed check does
      **not** update it.
- [x] `supabase test db`, `npm run lint`, `npm run typecheck`, `npm test` pass.

## Edge Cases

- **null/empty:** an empty queue, no households but the owner's, no audit rows,
  a heartbeat that has never run — each needs its own one-line empty state. A
  household with no members must render without crashing the membership area.
- **duplicates/idempotency:** approve is idempotent server-side; the UI must
  not double-fire on a double-tap — disable the control while its mutation is
  pending, the way the rest of the app does. Reject and Remove are behind
  confirmations, which covers the accidental case.
- **concurrency/race:** the queue can change under the admin (a new sign-up, or
  a second admin acting). Refetch after every mutation rather than mutating the
  cache by hand, and let a failed action surface its error. Do not poll.
- **permissions/visibility:** the client gate is cosmetic and must be treated
  as such — no admin data may be fetched before the gate resolves, or a
  non-admin's failed queries will fill the error log. Gate the queries on the
  `platform_admins` self-read (`enabled:`), the way `CatalogSection` gates on
  being opened. The panel's RPC must aggregate **counts**, never return other
  households' rows: a count of recipes is fine, a list of them is not.

## Output / Deliverables

**DB changes (P7-06)** — one migration, one table and one function.

The heartbeat, so the keep-alive's last run is readable from SQL instead of
only from the Netlify function log:

```sql
create table public.system_heartbeat (
  name text primary key,
  last_run_at timestamptz not null,
  detail jsonb not null default '{}'::jsonb
);
alter table public.system_heartbeat enable row level security;
-- No client policy. The keep-alive writes it with the service-role key;
-- admin_system_state reads it as a definer function.
```

`netlify/functions/keepalive.mts` gains one upsert on the success path only —
after `res.ok`, before its `logEvent` line. A failed check must leave the old
timestamp alone, or a broken keep-alive would keep reporting itself healthy.

Then the panel's function:

```
admin_system_state() returns jsonb
```

`security definer`, `search_path = ''`, revoked from `public`/`anon`, granted
to `authenticated`, `is_platform_admin()` guard raising `42501`. Returns one
object:

```jsonc
{
  "households": 3,
  "members": 5,
  "recipes": 142,
  "imports_this_week": 9,
  "keepalive_last_run": "2026-09-18T09:00:04Z" // or null if it has never run
}
```

Counts only. No row lists. It is a read, so it writes no audit row (P7-01's
decision).

**UI changes**

- `src/features/admin/adminApi.ts`: one `useQuery` per read
  (`admin_list_pending`, the audit log page, `admin_system_state`) and one
  `useMutation` per action, each invalidating the queries its action affects.
  Mirror `src/features/settings/catalogApi.ts` for shape and naming.
- `usePlatformAdmin()` in `adminApi.ts` or `AuthProvider.tsx`: selects the
  caller's own `platform_admins` row, `staleTime: Infinity`, same shape as
  `useApproval`.
- `AdminSection` in Settings: renders nothing unless `usePlatformAdmin()` says
  yes; one row, a Lucide icon, a `<Link to="/admin">`.
- `AdminPage`: `TopBar` with a back circle button (§12 pushed page), a heading,
  then four sections in the Settings stack shape. Gate the whole page on
  `usePlatformAdmin()`; while pending render nothing (the `AuthGate` precedent),
  on false `<Navigate to="/recipes" replace />`.
- The recipe picker reuses the extracted library search/filter/grid component
  if `P5-07` has landed; otherwise a plain search box over the same
  `useLibrary` data is acceptable and preferable to duplicating the filter UI.

**Test checklist** — `src/features/admin/AdminPage.test.tsx`, Vitest + Testing
Library, api module mocked:

- [x] the queue renders pending accounts oldest first
- [x] Approve calls the mutation once and the list refetches
- [x] Revoke calls its mutation
- [x] Reject asks for confirmation first, then calls its mutation
- [x] one membership action (e.g. `admin_add_member`) calls its mutation with
      the picked user, household and role
- [x] one recipe action (e.g. `admin_copy_recipe`) calls its mutation with the
      picked recipe and target
- [x] a `42501` from any action renders "not permitted", not a generic retry
- [x] a non-admin rendering `/admin` redirects and fires no admin query
- [x] the panel renders its counts from one mocked RPC result, and says so
      when the keep-alive has never run
- [x] a keep-alive timestamp older than 3 days renders as stale
- [x] the audit log renders newest first and requests a bounded page

`supabase/tests/00XX_admin_system_state.test.sql`

- [x] a non-admin calling `admin_system_state()` raises `42501`
- [x] an admin gets counts matching the fixture data
- [x] the result contains counts and a timestamp only — no household names, no
      emails, no rows from any household
- [x] an authenticated caller cannot select from or write to
      `system_heartbeat` directly

`netlify/tests/keepalive.test.ts`

- [x] a successful check upserts `system_heartbeat`
- [x] a non-2xx or a timeout leaves the previous timestamp alone

Manual

- [ ] at 390 px, every control clears 48 px and the screen reads correctly in
      both themes — **not seen rendered**, see the P7-05 criterion above

**Rollback notes**

- The screen is additive and reverting it removes an entrance, not a
  capability — the RPCs remain and the dashboard still works. Safe to revert
  alone.
- The panel's migration is one table and one function; reverting means a
  forward migration dropping both. `system_heartbeat` holds one row of
  operational data and nothing depends on it, so dropping it is safe.
- The keep-alive's upsert is on its success path only. If it is reverted, the
  panel's timestamp goes stale and reads as a warning — which is the correct
  failure direction.
- Nothing here writes data that the RPCs' own rollback notes do not already
  cover.

## Implementation notes

- **Build the queue first and ship it.** It is the one action that happens
  weekly; membership and recipe copying happen rarely. Four commits (queue,
  membership, recipes, panel) is better than one big one, and each has its own
  test.
- Do not optimistically remove a row from the queue. An approve that fails and
  a row that vanished is worse than a half-second wait.
- The audit log is append-only and will grow. Page it from the start (say 50
  rows, newest first, with a "load more") rather than adding paging later when
  it is slow.
- `imports_this_week`: find out what actually records an import before writing
  the count — `recipes.import_snapshot` / `source_url` with a `created_at`
  window is the likely source. This is the count of **successful** imports;
  failures are deliberately not tracked (see Context).
- The heartbeat upsert goes in `keepalive.mts` after `res.ok` and before its
  `logEvent` line, so one run still produces one log line. Use
  `on conflict (name) do update`, keyed `'keepalive'`.
- Keep every `42501` message the same sentence across the screen; write it once
  in `adminApi.ts` next to the hooks, the way `P5-08-09` puts save messages in
  one module.

## Open questions

All three of this spec's original questions are answered; kept here so the
reasoning is not re-litigated.

- ~~**Failed imports are not currently stored.**~~ **Answered:** dropped from
  the panel and moved to §14's later ideas. Nothing durable records a failure,
  so the line cost a new table written on every failed import. Build the
  proper list when a broken domain actually costs something.
- ~~**Keep-alive last-run has the same problem.**~~ **Answered:** built, via
  the one-row `system_heartbeat` table above. It is cheap, and it is the line
  that tells a paused project apart from a broken refresh — which P6 needs too.
- ~~**P6-01's sign-out reports.**~~ **Answered:** out, for the same reason as
  failed imports. Revisit after P6 lands, when the owner has said where those
  reports should live.
