# P7-07 — Notify the owner when an account goes pending

|                   |                                                  |
| ----------------- | ------------------------------------------------ |
| **Phase / tasks** | P7 — P7-07                                       |
| **Spec**          | `PLAN.md` §14 ("Ideas worth having", first), §5  |
| **Depends on**    | `P7-01-02-admin-foundation.md` — the queue this notifies about is the one those RPCs drain. Can be built in parallel with `P7-05-06`. |
| **Blocks**        | nothing                                          |
| **Status**        | **Deferred.** Low value until a sign-up is actually missed — see below. |

## Deferred, deliberately

**Do not build this yet.** Decided with the owner: once `/admin` exists
(`P7-05-06-admin-screen.md`) the queue is a screen already being opened, and a
queue with two accounts in it is not one that gets forgotten. The trigger to
pick this spec up is a real missed sign-up — somebody waiting on the approval
screen longer than they should have. Until then it is a notification channel,
an API key and a cron job bought against a problem that has not happened.

The spec below is complete and the channel decision is made, so it can be
built in an afternoon when that day comes.

## Context

§14: "A queue nobody looks at is not a queue. One email or push when a row
appears."

Today a sign-up inserts a row into `account_approvals` via the
`add_pending_approval` trigger on `auth.users`
(`supabase/migrations/0023_account_approvals.sql`) and nothing happens. The
person waits on the "waiting for approval" screen until the owner happens to
open the dashboard. With P7-05's queue that becomes "until the owner happens to
open `/admin`", which is the same problem with a nicer screen.

**Why this is the smallest task in P7 and still needs a spec.** The mechanism
is a choice with real consequences: a trigger that makes an outbound HTTP call
inside the `auth.users` insert transaction can make **sign-up itself fail or
hang** if the notification endpoint is slow. That is the trap to avoid. The
notification must not be able to break the thing it is notifying about.

**What exists**

- `netlify/functions/keepalive.mts` — a Netlify **scheduled** function, with
  `export const config: Config = { schedule: '0 9 */3 * *' }`, reading
  `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from `Netlify.env`, one
  `logEvent` line per run, `reportError` on failure, an 8 s
  `AbortSignal.timeout`. This is the shape to copy.
- `netlify/functions/lib/report.ts` — `logEvent(event, fields)` and
  `reportError(error, context)` with secret redaction.
- `netlify/tests/` — the function test pattern (`netlify/tests/auth.test.ts`
  and friends), run by Vitest from `vite.config.ts`'s
  `include: ['src/**/*.test.{ts,tsx}', 'netlify/**/*.test.ts']`.
- The service-role key is used **only inside Netlify functions**, never shipped
  to the browser (`CLAUDE.md`).

**Files touched**

- `netlify/functions/notify-pending.mts` — **new.**
- `netlify/tests/notify-pending.test.ts` — **new.**
- `supabase/migrations/00XX_pending_notified.sql` — **new.** One column.
- `supabase/tests/…` — extend the existing approvals test, or a new small file.
- `README.md` — the two new environment variables.

## Goal

- A new pending account produces exactly one notification to the owner.
- An already-approved sign-in produces none.
- The notification cannot delay, fail, or otherwise affect sign-up.
- A notification that fails to send is retried on the next run and reported,
  not lost silently.

## Non-goals

- No in-app notification centre, no web push subscription management. One
  channel — email via Resend (see Open questions) — and that is all.
- No notification for anything other than "an account went pending". Not
  approvals, not new households, not failed imports.
- No new dependency for sending. One `fetch` to Resend's HTTP API; the SDK
  adds nothing over it (`CLAUDE.md`: dependencies beyond §2 need a reason in
  the commit message).
- No templating engine. One subject line and three lines of body.
- Not touching `add_pending_approval` or the sign-up path at all.

## Acceptance Criteria

- [ ] Given a new sign-up, when the notifier next runs, then the owner receives
      exactly one notification naming the account's email and sign-up time.
- [ ] Given the same pending account, when the notifier runs again, then no
      second notification is sent.
- [ ] Given an existing, already-approved account signing in, when the notifier
      runs, then nothing is sent.
- [ ] Given three sign-ups since the last run, when the notifier runs, then one
      notification covering all three is sent (or three, one each — decide and
      state it), and each row is marked.
- [ ] Given the notification channel returns a non-2xx, when the run ends, then
      the rows are **not** marked, one `reportError` is emitted, and the next
      run retries.
- [ ] Given the channel times out, when the abort fires, then the run reports
      and exits without marking, exactly as `keepalive.mts` handles its timeout.
- [ ] Given `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` or the channel's
      credential is missing, when the function runs, then it reports
      `outcome: 'misconfigured'` and returns — it does not throw an unhandled
      error.
- [ ] Given any run, when the log is read, then there is **one** canonical
      `logEvent` line for it, carrying `outcome`, how many accounts were
      notified, and `duration_ms` — and no email address or credential in any
      redacted field it should not be in.
- [ ] Given sign-up, when a notification cannot be sent for any reason, then
      sign-up still completes normally — verified by the fact that nothing in
      the sign-up path calls this at all.
- [ ] `npm run lint && npm run typecheck && npm test` and `supabase test db`
      pass.

## Edge Cases

- **null/empty:** no pending accounts is the normal case — send nothing and log
  `outcome: 'ok', notified: 0`. An `account_approvals` row with a null `email`
  (possible: the column is nullable) still notifies, naming the user id.
- **duplicates/idempotency:** this is the whole design. A `notified_at
  timestamptz` column on `account_approvals`, set **after** a successful send,
  is what makes "exactly one" true. Select `where approved_at is null and
  notified_at is null`. Mark by the ids that were actually included in the
  message that succeeded, not by re-selecting.
- **concurrency/race:** two runs overlapping (a manual invoke during a
  scheduled one) would both select the same rows. Either mark before sending
  and accept a lost notification on failure, or mark after and accept a
  possible duplicate — **prefer marking after**, because a duplicate email is
  harmless and a silently dropped one is not. Note the choice in a comment.
- **permissions/visibility:** the function reads `account_approvals` with the
  service-role key, which bypasses RLS. It must select only `user_id`, `email`
  and `created_at` for pending rows, and send nothing else. No household data,
  no recipe data, nothing about existing members. `notified_at` gets **no**
  client-facing policy: `account_approvals`'s existing select-own policy means
  the account can see its own `notified_at`, which is harmless, but confirm
  that is the only exposure.

## Output / Deliverables

**DB changes** — one migration, one column:

```sql
alter table public.account_approvals add column notified_at timestamptz;
```

No new policy. Existing rows stay null, which means every currently-pending
account will be notified once on the first run — that is correct, not a bug,
but say so in the commit message so the first run's volume is not a surprise.

**Function** — `netlify/functions/notify-pending.mts`, modelled line for line
on `keepalive.mts`:

- `export const config: Config = { schedule: '…' }` — hourly is plenty; the
  owner is not approving accounts at 3 a.m. See Open questions.
- Read `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY` and
  `OWNER_NOTIFY_EMAIL`; report `misconfigured` and return if any is absent.
- `GET /rest/v1/account_approvals?select=user_id,email,created_at&approved_at=is.null&notified_at=is.null&order=created_at.asc`
  with the service-role key, 8 s timeout.
- Zero rows → one `logEvent` line, return.
- `POST https://api.resend.com/emails` with
  `authorization: Bearer ${RESEND_API_KEY}`, `to: OWNER_NOTIFY_EMAIL`, a
  subject naming the count, and a body of one line per account. Non-2xx or
  throw → `reportError`, return **without** marking.
- Success → `PATCH` those rows' `notified_at`, then one `logEvent` line with
  `outcome`, `notified`, `duration_ms`.

Pure parts (the message body builder, the decision of which rows to notify)
live in a small module under `netlify/functions/lib/` so they can be tested
without a network: plain data in, plain data out (`CLAUDE.md`).

**Test checklist** — `netlify/tests/notify-pending.test.ts`, with `fetch`
stubbed the way the existing function tests stub it:

- [ ] zero pending rows sends nothing and logs one line with `notified: 0`
- [ ] one pending row sends once and patches `notified_at` for that id
- [ ] a row with `notified_at` already set is not selected
- [ ] an approved row is not selected
- [ ] a non-2xx from the channel does not patch and reports once
- [ ] a timeout does not patch and reports once
- [ ] missing env reports `misconfigured` and returns
- [ ] the message body builder is tested on its own: three accounts, one with a
      null email

**Rollback notes**

- Reverting the function stops notifications; nothing else changes. The
  `notified_at` column is inert and can stay.
- The failure mode to watch on first deploy is a notification storm from the
  backlog of existing pending rows. If that is a concern, the safe first
  deploy is: run the migration with
  `update public.account_approvals set notified_at = now() where approved_at is null;`
  in the same migration, so only accounts pending **after** this ships are
  notified. Decide which behaviour is wanted before writing the migration.

## Implementation notes

- **Do not put the HTTP call in a Postgres trigger.** `pg_net` or an
  `http` extension call inside the `auth.users` insert can make sign-up hang or
  fail on a slow endpoint — the notification would break the thing it exists to
  report. A polled Netlify scheduled function is slower by up to one interval
  and cannot hurt anything. That latency is acceptable for a queue drained by
  hand.
- Copy `keepalive.mts` wholesale and change the body. It already gets the env
  handling, the timeout, the single-log-line discipline and the error reporting
  right.
- `logEvent` fields are redacted by key name — check `netlify/functions/lib/report.ts`
  before putting an email address in a field; use a count plus the user ids if
  the channel's own payload already carries the address.
- One commit, subject `P7-07: …`.

## Open questions

- ~~**Which channel.**~~ **Answered: email via Resend.** One `fetch` to
  `https://api.resend.com/emails`, no SDK, and sending to the owner's own
  account address needs no verified domain — so no DNS work to ship it. Two
  environment variables in the Netlify **functions** env:
  `RESEND_API_KEY` and `OWNER_NOTIFY_EMAIL`. Neither is hardcoded; if either is
  missing the function reports `misconfigured` and returns.

  Rejected: **web push** (subscription storage, VAPID keys and a
  service-worker handler, far more than "one email or push" implies), and
  **Sentry as the notifier** — it looks free, but it groups identical errors,
  so the second sign-up inside a window would silently not alert, and it
  pollutes the error metrics with events that are not errors.
- **Schedule.** Hourly is the assumption. Every 15 minutes is possible but the
  queue is drained by hand, so it buys nothing.
- **One message for several accounts, or one each.** One each is simpler to
  mark and reads better on a phone; one batched message is quieter. Default to
  one each, since three simultaneous sign-ups is not a scenario this app has.
