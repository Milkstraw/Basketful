# #70 — Household display names

|                |                                                                        |
| -------------- | ---------------------------------------------------------------------- |
| **Issue**      | [#70](https://github.com/Milkstraw/Grocery-List/issues/70) |
| **Spec**       | This file. `PLAN.md` has no section for it; see Open questions.        |
| **Depends on** | nothing                                                                |
| **Blocks**     | [#71](https://github.com/Milkstraw/Grocery-List/issues/71), `71-list-push-notifications.md` (the name goes in the message) |
| **Migration**  | `0028`                                                                 |
| **Status**     | Not started                                                            |

## Context

#71 adds a push notification when someone adds items to a store's list:
"Sarah has added items to the Winco list!" That sentence needs a name, and the
app has none. This spec adds one; #71 sends the notification. The name
is useful on its own, so it lands first.

- **Today:** a person is an `auth.users` row plus a `household_members` row,
  which is `(household_id, user_id, role)` and nothing else
  (`supabase/migrations/0001_foundations.sql:24`). There is no display name
  anywhere. Google's `full_name` sits in `auth.users.raw_user_meta_data`,
  which a client cannot read for another user.
- **Why not `user_settings`:** its only policy is `user_settings_all`,
  `user_id = auth.uid()` for every operation (`0001_foundations.sql:104`). A
  name stored there can never be read by the other household member in-app.
- **Why not `household_members`:** the name is captured **before** approval,
  when the account belongs to no household yet (decided with the owner, below).
- **Sign-up today:** `AuthGate.tsx:103` renders `NoHouseholdPage` for any
  signed-in account with no household. That page shows "Waiting for approval"
  to a pending account (`NoHouseholdPage.tsx:24-31`) and `CreateHousehold` to
  an approved one. Everything else is behind `<Outlet />` at `AuthGate.tsx:104`.
- **Settings today:** `SettingsPage` in `src/app/pages.tsx:36-56` renders
  sections in a fixed order starting with `WeekStartSection`.
  `WeekStartSection.tsx` is the upsert-and-toast pattern to copy.
- **Seeded users:** `supabase/seed.sql` creates anonymous "local test user"
  members through `dev_join_seed_household()` (lines 7-24) and the P8-02 demo
  member. None would have a profile, so without a seed change every local
  sign-in and `npm run shots` would stop at the name step.
- **Files touched:**
  - `supabase/migrations/0028_profiles.sql` — **new.** Table, helper, policies.
  - `supabase/tests/0028_profiles.test.sql` — **new.** (Shares a prefix with
    `0028_demo_household.test.sql`, a seed test with no migration of its own.
    Harmless; noted so nobody renames one.)
  - `supabase/seed.sql` — profiles for the demo member and for anonymous
    local test users.
  - `src/types/database.ts` — regenerated.
  - `src/lib/displayName.ts`, `src/lib/displayName.test.ts` — **new.** Pure.
  - `src/features/auth/profileApi.ts` — **new.** `useProfile()`, `useSaveProfile()`.
  - `src/features/auth/NameForm.tsx` — **new.** Shared by the three places below.
  - `src/features/auth/NoHouseholdPage.tsx` — the form on the waiting screen.
  - `src/features/auth/AuthGate.tsx` — the one-time step for members with no name.
  - `src/features/settings/DisplayNameSection.tsx` — **new.**
  - `src/app/pages.tsx` — the new section goes first.
  - `e2e/signup.spec.ts` — fills in the name on the waiting screen.
- **Files read for reference:** `0023_account_approvals.sql` (the pending
  trigger and select-own policy), `0001_foundations.sql:69-85`
  (`is_household_member`, the helper shape to copy), `InstallSection.tsx`.

## Goal

- Every account has a display name it chose, set before approval and
  changeable at any time from the first section of Settings.
- A household member can read the names of the people they share a household
  with, and nobody else's.
- Accounts that exist before this ships are asked once, the next time they
  open the app.

## Non-goals

- Showing names anywhere in the UI except Settings and the waiting screen.
  "Added by Sarah" on an item row is possible afterwards, not built here.
- Showing the name in the `/admin` approval queue next to the email. A small
  follow-up (`admin_list_pending()` gains a column); left out to keep this spec
  what was agreed.
- Avatars, pronouns, or any other profile field. One column.
- Unique names. Two people called Sam in one household is their business.
- Including profiles in Settings > Export or in `import_household`.
- Using the name for sign-in. It is a label, nothing more.

## Acceptance Criteria

- [ ] Given a new sign-up, when the waiting-for-approval screen shows, then it
      asks for a name, and saving it creates the `profiles` row.
- [ ] Given a pending account that has saved a name, when it reloads, then the
      waiting screen shows the saved name and does not ask again.
- [ ] Given an approved household member with no profile (the two existing
      owners), when they next open the app, then they see the name step once
      before any screen, and never again after saving.
- [ ] Given any signed-in member, when they open Settings, then "Your name" is
      the first section, shows the current name, and saving a new one updates it.
- [ ] Given a name with leading or trailing spaces, when saved, then it is
      stored trimmed; given one that is empty after trimming, longer than 30
      characters, or containing a control character (a newline, a tab), then
      the form refuses it with a message and nothing is written.
- [ ] Given two members of one household, when either reads `profiles`, then
      they see both rows; given a member of a different household, then they
      see only their own.
- [ ] Given a pending account in no household, when it reads `profiles`, then
      it sees its own row.
- [ ] Given any authenticated user, when they try to insert or update a
      profile for another user id, then RLS refuses it.
- [ ] Given `admin_reject_account()` deletes a user, when it runs, then the
      profile goes with it (`on delete cascade`).
- [ ] Given `supabase db reset`, when the local test user or the demo member
      signs in, then no name step appears.
- [ ] `npm run lint && npm run typecheck && npm test`, `supabase test db` and
      `npm run test:e2e` pass.

## Edge Cases

- **null/empty:** no profile row is the normal state for an account that has
  not answered yet; the UI treats it as "ask". A profile with an empty name
  cannot exist: the table check refuses it, and `displayName.ts` refuses it
  first with a friendlier message.
- **duplicates/idempotency:** saving is an upsert on `user_id`, so a
  double-tap or a save from two devices converges on the last write.
- **concurrency/race:** the name step and the Settings section write the same
  row the same way. The last write wins, which is the right answer for a label.
- **permissions/visibility:** the select policy has to include the caller's
  own row **explicitly**. A pending account belongs to no household, so a
  policy of only "shares a household with me" would let it write a row it
  could never read back. The `or` is load-bearing; the DB test pins it.
- **offline:** the profile query failing must not lock anyone out of an app
  that otherwise works offline. Only a successful read that returns no row
  shows the name step; an error lets the app through, and the step appears
  on the next load that succeeds.

## Output / Deliverables

**DB** — `supabase/migrations/0028_profiles.sql`:

```sql
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (
    char_length(display_name) between 1 and 30
    and display_name = btrim(display_name)
    and display_name !~ '[[:cntrl:]]'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Same shape as is_household_member: security definer to read
-- household_members without recursing through its policy, the caller fixed
-- inside via auth.uid().
create or replace function public.shares_household_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members mine
    join public.household_members theirs on theirs.household_id = mine.household_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user_id
  );
$$;
revoke execute on function public.shares_household_with(uuid) from public, anon;
grant execute on function public.shares_household_with(uuid) to authenticated;

alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.shares_household_with(user_id)));
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
```

No delete policy: a profile leaves with its `auth.users` row. No backfill:
existing members are asked in the app (Goal 3). Regenerate `database.ts`.

**Seed** — `supabase/seed.sql`: `dev_join_seed_household()` also inserts a
profile named `Local tester` for an anonymous user, and the P8-02 demo member
gets one named `Sam`.

**UI**

- `src/lib/displayName.ts`: `normalizeDisplayName(input: string)` returning
  `{ ok: true, value }` or `{ ok: false, reason: 'empty' | 'too-long' | 'control' }`.
  Trims first, then checks. The one place the rule lives on the client; the
  table check is the backstop.
- `src/features/auth/profileApi.ts`: `useProfile()` keyed
  `['profile', userId]`, `maybeSingle()` on the caller's own row;
  `useSaveProfile()` upserting `{ user_id, display_name }` on `user_id` and
  invalidating that key.
- `src/features/auth/NameForm.tsx`: one labelled input (`Your name`), one
  submit button, the inline error from `normalizeDisplayName`. A 48 px button,
  section 12 tokens, no emoji.
- `NoHouseholdPage.tsx`, pending branch: `NameForm` above the waiting message
  while there is no profile; once saved, the message reads "Signed in as
  {name} ({email})". The approved-no-household branch (`CreateHousehold`) is
  unchanged.
- `AuthGate.tsx`: between line 103 and 104, a member whose profile query
  succeeded with no row gets a full-screen `NameForm` headed "What should we
  call you?" instead of the `<Outlet />`. Fetch the profile alongside the
  household, not after it, so a normal load gains no extra round trip.
- `DisplayNameSection.tsx`: heading "Your name", the current value in the
  input, a save button, `toast.error` on failure. First child of the settings
  `div` in `pages.tsx`, above `WeekStartSection`.

**Test checklist**

- [ ] `displayName.test.ts`: trims; refuses empty, whitespace-only, 31
      characters, a newline, a tab; accepts 30 characters and non-ASCII
      ("Zoë", "José").
- [ ] `0028_profiles.test.sql`: own row readable with no household; a
      shared-household row readable; a foreign-household row not readable;
      insert and update for another user refused; the check constraint
      refuses the same inputs `displayName.test.ts` does; deleting the auth
      user deletes the profile; `anon` reads nothing.
- [ ] `NoHouseholdPage` test: pending with no profile shows the form; pending
      with a profile shows the name and no form.
- [ ] `AuthGate` test: member with no profile gets the step; member with one
      gets the outlet; a profile query **error** gets the outlet.
- [ ] `DisplayNameSection` test: shows the current name, saves a new one,
      toasts on failure.
- [ ] `e2e/signup.spec.ts`: after "Waiting for approval", fill `Your name`,
      save, see it echoed; the rest of the flow unchanged.

**Rollback notes**

- Reverting the UI leaves an unused table; harmless. #71 reads it, so
  revert that first if both go.
- Dropping the table is a new migration, never an edit to `0028`.

## Implementation notes

- Mirror the household query's handling in `AuthGate` (the P6 transient-failure
  path) for the profile query rather than inventing a second one. The one
  difference is the fail-open rule in Edge Cases.
- The name renders into a push notification title in #71. The
  control-character rule is what keeps a pasted newline from breaking that
  layout. Do not relax it without reading that spec.
- Commits start `#70:`. The migration, seed and DB test first; then the UI
  and the e2e change.

## Open questions

- ~~**Where is the name captured?**~~ **Answered with the owner: on the
  waiting-for-approval screen**, so it exists before approval. Rejected:
  after approval on first load (collects names only from accepted accounts,
  but not when the owner wanted it); never blocking with an email-derived
  default.
- ~~**Where is it stored?**~~ **Answered: a new `profiles` table**, for the
  reasons in Context. Rejected: `user_settings` (select-own forever), auth
  user metadata (outside the migrations and invisible to pgTAP).
- **Assumption — existing accounts.** The waiting screen only reaches new
  sign-ups, and the owners are already members. The `AuthGate` step covers
  them and any account approved in the gap between deploys. It is the same
  form, not a second flow.
- **Assumption — 30 characters.** Long enough for a real first name or a
  nickname, short enough that "{name} has added items to the Winco list!" fits
  a notification title on a phone.
- **No `PLAN.md` section.** P7 and P8 got `PLAN.md` §14 and §15 before their
  specs; this went through a design session instead, and this file and #71's
  are the spec. If a `PLAN.md` §16 is wanted for consistency, it summarises
  the two files and adds nothing new.
