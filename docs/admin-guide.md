# The admin portal

Basketful's owner-only screen: approve accounts, place people in households,
move recipes between them, and see whether anything is wrong. It is the
running record of every change one person makes to another person's data, so
it logs first and asks questions second.

This is a manual, not a spec. The specs are
[`docs/specs/P7-01-02-admin-foundation.md`](specs/P7-01-02-admin-foundation.md),
[`P7-03-04`](specs/P7-03-04-admin-households-recipes.md) and
[`P7-05-06`](specs/P7-05-06-admin-screen.md).

## Do you need to set anything up first?

**No.** You do not create an admin account, and there is no separate admin
login. Being an admin is a row in `platform_admins` keyed to your ordinary
Basketful user id, and migration `0024_admin_foundation.sql` inserts that row
for you when it runs:

```sql
insert into public.platform_admins (user_id)
select u.id from auth.users u where u.id = '6f399218-bba5-49b2-a8b0-328fbbaba1e4'
on conflict (user_id) do nothing;
```

That id is the owner account from `0005_household_members.sql`. The `select`
makes it a no-op where the account does not exist, which matters below.

Sign in as you always do. Nothing else.

## Getting in

1. Sign in.
2. Go to **Settings**.
3. The **Admin** card is at the bottom — "Approve accounts, place people in
   households, and move recipes between them."
4. Tap **Open the admin portal**.

Or go to `/admin` directly. The portal is a pushed page with a back arrow, not
a fifth tab.

**If the Admin card is not there,** you are not in `platform_admins`. The card
renders for admins only, and `/admin` redirects everyone else to `/recipes`.
Two reasons it happens:

- **On the local stack.** The seed is a no-op there, because the owner's
  `auth.users` row does not exist locally. Sign in as your local dev user,
  find its id, and insert it by hand:

  ```sql
  insert into public.platform_admins (user_id)
  select id from auth.users order by created_at limit 1
  on conflict (user_id) do nothing;
  ```

- **On the hosted project, if your account is not that id.** Check with
  `select id, email from auth.users;` in the SQL editor and insert the right
  id the same way. Nothing in the app can do this for you — deliberately:
  there is no "make me an admin" button, and no RPC grants admin to anyone.

Hiding the card is a convenience, not the boundary. Every action behind it is
a Postgres function that refuses a non-admin with `42501` whether or not they
ever saw the card.

## The six panels

### System state

One line of counts — households, members, recipes, imports this week — and
when the keep-alive last ran. The keep-alive is what stops the free-tier
Supabase project pausing after seven idle days, and a paused project looks
exactly like being signed out. If that line says the last run was **more than
three days ago**, or that it has never run, treat it as the first suspect for
any "I got signed out" report before reading anything into the rest.

Counts only, never rows. This is the one place that reads across every
household, so it is allowed to say how many recipes exist and not which.

### Waiting for approval

Every new sign-up lands here. Each shows an email and when it was created,
oldest first.

- **Approve** — sets `approved_at` and lets them in. They still have no
  household; they will appear under *Nobody's household yet*.
- **Reject** — asks first, and the warning is accurate: the account is
  **deleted**, not refused. Their sign-in stops working and the row is gone.
  The audit entry survives with their email in it.

**Reject refuses an account that already belongs to a household.** Remove
them from it first, or the call fails with "Not permitted". That is a guard
against deleting somebody's live account from the wrong queue, not a bug.

### Households

Every household, with its members.

- **The role dropdown** sets owner or member. Be aware that **role is
  currently decorative** — no policy and no screen gates on it today, so
  changing it records intent rather than changing what anyone can do.
- **Revoke** puts an account back in the approval queue. It does not delete
  anything; they simply wait again.
- **Remove** takes someone out of a household. The household's recipes, plans,
  stores and catalog all stay exactly where they are, including when you have
  just removed the last member. An empty household is not an error — the data
  is there for whoever is added next.

### Nobody's household yet

Approved accounts with nowhere to go. For each, either pick an existing
household from the dropdown and add them, or create a household for them by
name. This is the normal path for a second person: approve, then place.

### Recipes

Search the library, then act on a row.

- **Copy into…** — pick a target household first, then **Copy**. The recipe is
  duplicated into that household as their own.
- **Promote** — copies a recipe into the global Basketful collection that
  everyone sees. **Demote** removes it from that collection again.

Four things worth knowing before you copy:

1. **Only an original can be copied.** Asking for a variant is refused
   outright rather than quietly landing as somebody's original.
2. **A copied import arrives locked**, exactly as the household's own imports
   do. They edit it by making a variant — that is the normal flow, not a
   failure.
3. **The image does not travel.** Recipe images sit behind per-household
   storage rules, so a copied path would be unreadable to the target. The
   recipe arrives without its photo.
4. **Household-private tags are dropped**, shared vocabulary is kept. A tag
   the source household invented means nothing in the target.

The copy is re-attributed to the target household's owner, so they can edit
what they were just given.

### What has been done

The audit log, newest first, 50 at a time. Every write the portal makes lands
here in the same transaction as the change itself — approve, revoke, reject,
add member, set role, remove member, create household, copy, promote, demote.
Reads are not logged; looking at the system state leaves no trace.

Nothing in the application can edit or delete an audit row. There is no
policy that allows it, for you or anyone.

## When something refuses

The portal reports the database's own answer rather than a generic apology.
"Not permitted" means exactly that, and retrying will not help — it is a rule,
usually one of the guards above. Anything else is shown as the database
phrased it.

## What the portal deliberately cannot do

- Grant admin to anyone, including you. That is a SQL insert, by hand.
- Read anyone's recipes, plans or lists. It moves and counts them; it does not
  open them.
- Edit or remove its own audit trail.
- Undo a reject. The account is gone; only the log entry remains.
