# REL-01…05 — Version number, "What's new" card, and "update ready" banner

|                   |                                                                          |
| ----------------- | ------------------------------------------------------------------------ |
| **Phase / tasks** | REL — REL-01, REL-02, REL-03, REL-04, REL-05                             |
| **Spec**          | `PLAN.md` §3 (`user_settings`), §4.9 (PWA), §12 (sheets, banners)        |
| **Migration**     | 0031 (0030 is claimed by P9-01)                                          |
| **Depends on**    | nothing                                                                  |
| **Blocks**        | nothing                                                                  |
| **Status**        | In progress                                                              |

## Context

The app is opening to more households. Fixes and features ship often, and
nobody using the app can tell what changed or whether they are running the
latest code.

- **Today:**
  - `package.json` `version` is `0.0.0`. The only build identity is
    `import.meta.env.VITE_APP_RELEASE` (`vite.config.ts`), Netlify's
    `COMMIT_REF`, which tags Sentry reports. It means nothing to a user.
  - `public/sw.js` serves navigations network-first, so a fresh launch picks
    up a new deploy. But an installed iPhone app that iOS keeps suspended in
    the background resumes on the JavaScript it loaded days ago, and nothing
    tells the user a newer build exists. Everything that is not a navigation
    is served cache-first, so a plain `fetch('/version.json')` would get the
    stale copy from the cache.
  - `user_settings` (0001) is one row per user, with RLS `user_id = auth.uid()`
    for every command. Rows are created on demand by `upsert` (see
    `UnitsSection.tsx`), so a user may have no row.
- **Decided with the owner (2026-09-25):**
  - The build that finishes phase 8 is **1.0.0**. After that, a feature bumps
    the minor number and a fix bumps the patch number.
  - **No version skips the card.** A patch release shows it as well.
  - Whether someone has seen a release is stored **per account**, not per device.
  - Include the "update ready" banner.
  - Notes list only the changes a user would **notice**, in plain language.
- **Files touched:**
  - `src/lib/releases.ts` (+ test) — **new**, pure: version parsing and
    comparison, which releases are unseen, what to store as seen.
  - `src/features/releases/notes.ts` (+ test) — **new**, the release notes
    data.
  - `src/features/releases/api.ts` — **new**, reads and writes
    `last_seen_version`.
  - `src/features/releases/WhatsNewSheet.tsx`, `WhatsNewGate.tsx`,
    `WhatsNewSection.tsx` (+ tests) — **new**, the card and the Settings row.
  - `src/features/releases/useUpdateAvailable.ts`, `UpdateBanner.tsx`
    (+ tests) — **new**, the banner.
  - `vite.config.ts` — defines `VITE_APP_VERSION` from `package.json`; emits
    `dist/version.json` at build time.
  - `src/vite-env.d.ts` — types the new env value.
  - `public/sw.js` — excludes `/version.json` from the cache.
  - `src/app/AppShell.tsx` — mounts the update banner and the card.
  - `src/app/pages.tsx` — the Settings row.
  - `supabase/migrations/0031_last_seen_version.sql`,
    `supabase/tests/0031_last_seen_version.test.sql` — **new**.
  - `src/types/database.ts` — regenerated.
  - `package.json` — `version` becomes `1.0.0`.
  - `CLAUDE.md` — the rule for writing release notes.

## Goal

- **REL-01** One version number, in `package.json`, that is also shown in the
  app. Release notes live in the code as typed data, and a test fails if the
  newest released entry does not match `package.json`. The pure logic has
  Vitest tests.
- **REL-02** `user_settings.last_seen_version` (nullable text), which only its
  owner can read and write.
- **REL-03** After sign-in, inside the app shell, a bottom sheet titled
  "What's new" shows every release the user has not seen, newest first, with a
  **New** list and a **Fixed** list for each. One "Got it" button (48 px)
  records the current version as seen. A "What's new" section in Settings
  shows the version number and opens the full history.
- **REL-04** When a newer build has been deployed while the app was open or
  suspended, a banner reads "A new version of Basketful is ready." with a
  48 px "Reload" button.
- **REL-05** `CLAUDE.md` says how notes are written. 1.0.0's notes are written.

## Non-goals

- Editing notes without a deploy (no table, no admin screen).
- Different notes per household, or per platform.
- Forcing a reload, or reloading on its own. The user taps Reload.
- Changing how `sw.js` caches the shell.
- Showing the card on routes outside `AppShell` (cook mode, add-to-day). It
  waits until the user is next in the shell.
- A "what's coming" roadmap.

## Acceptance Criteria

- [ ] Given `package.json` at `1.0.0`, When `notes.test.ts` runs, Then it
      passes only if the first entry that is not `next` is `1.0.0`. Versions
      are strictly descending, each release has a `YYYY-MM-DD` date, and each
      has at least one item.
- [ ] Given `last_seen_version = '1.0.0'` and current `1.2.0`, with releases
      1.2.0, 1.1.0 and 1.0.0, When the shell mounts, Then the sheet shows
      1.2.0 and 1.1.0 and not 1.0.0.
- [ ] Given `last_seen_version = null` and an account created before 1.0.0's
      date, When the shell mounts, Then the sheet shows every release dated
      after the account was created.
- [ ] Given `last_seen_version = null` and an account created on or after the
      newest release's date (a new user), When the shell mounts, Then no sheet
      shows, and `last_seen_version` is written as the current version.
- [ ] Given `last_seen_version = '1.3.0'` (seen on a newer device) and a
      stale build at `1.2.0`, When the shell mounts, Then no sheet shows and
      `last_seen_version` is not changed.
- [ ] When the user taps "Got it" or closes the sheet, Then
      `last_seen_version` becomes the current version, and the sheet does not
      show again on this device or any other.
- [ ] Given the write fails, Then the sheet still closes, the error is
      reported, and the sheet shows again next launch. No toast.
- [ ] Given the Settings screen, Then it shows "Version 1.0.0" and a "See
      what's new" button that opens every release. Closing it writes nothing.
- [ ] Given a build whose `version.json` `build` differs from the running
      build, When the page becomes visible again, or on the 30-minute poll
      while visible, Then the banner shows. "Reload" calls
      `location.reload()`.
- [ ] Given the running build is `dev`, or the fetch fails, or the JSON is
      malformed, Then no banner shows and nothing is reported.
- [ ] `sw.js` never serves `/version.json` from the cache.
- [ ] pgTAP: the column exists and is nullable. A user can set their own
      value and cannot read or change another user's.

## Edge Cases

- **null/empty:** No `user_settings` row counts the same as
  `last_seen_version = null`. An empty `new` or `fixed` list hides that
  heading. A `last_seen_version` that does not parse is treated as null.
- **duplicates/idempotency:** The "seen" write is an upsert of the same value.
  Writing it twice is harmless. The gate writes at most once per mount.
- **concurrency/race:** Two devices open at once: both show the card, and
  both write the same version. That is fine. A stale device never lowers the
  stored value, because the write only happens when the current version is
  newer than the stored one, or the stored one is null.
- **permissions/visibility:** Covered by the existing `user_settings_all`
  policy. There is no new policy and no RPC, because it is a single-table,
  single-row write.
- **approval queue:** A user who signed up, waited for approval, and was
  approved after a release will see that release. This is accepted, since it
  is at most a card or two.
- **date granularity:** A release dated on the same UTC day an account was
  created counts as already seen by that account.

## Output / Deliverables

- **API / DB / UI changes:** migration 0031 adds one nullable column. UI adds
  one sheet, one Settings section, and one banner. `/version.json` is a new
  static file, `{ "version": "1.0.0", "build": "<COMMIT_REF>" }`.
- **Test checklist:** `src/lib/releases.test.ts`,
  `src/features/releases/notes.test.ts`, `WhatsNewGate.test.tsx`,
  `WhatsNewSection.test.tsx`, `useUpdateAvailable.test.ts`,
  `UpdateBanner.test.tsx`, `src/app/serviceWorker.test.ts` (the exclusion),
  `supabase/tests/0031_last_seen_version.test.sql`.
- **Rollback notes:** Removing the gate and banner from `AppShell` turns the
  feature off. The column is nullable and unused elsewhere, so it can stay.

## Implementation notes

- **Unreleased work:** The top entry of `notes.ts` may be
  `{ version: 'next', … }`. The app never shows it. Pull requests into
  `P5-P8` add their lines there. A release to `main` renames it to the new
  version, dates it, and bumps `package.json` in the same commit.
- **Build id, not semver, drives the banner.** Any deploy ships new
  JavaScript, including one without a version bump, and the banner exists to
  get that code running. The banner therefore compares `build`.
- **Emitting `version.json`:** use a few lines of Vite plugin in
  `vite.config.ts` (`generateBundle` → `this.emitFile`). No new dependency.
- **Fetching it:** fetch with `{ cache: 'no-store' }`, and exclude the path in
  `sw.js`, because the service worker intercepts regardless of the fetch's
  cache mode.
- **Account creation date:** comes from `session.user.created_at`. No query is
  needed.
- The card reuses `components/ui/sheet.tsx`. No new dependency is added.

## Open questions

- None. The five decisions above were made with the owner on 2026-09-25. The
  1.0.0 date is the day this is built. Change it in the release commit to
  `main` if that lands on a different day.
