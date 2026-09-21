# P6 — Session durability: never log in in the store

|                   |                                                      |
| ----------------- | ---------------------------------------------------- |
| **Phase / tasks** | P6 — P6-00 (owner), P6-01, P6-02, P6-03, P6-04, P6-05 |
| **Spec**          | `PLAN.md` §5, §6, §12 (offline state)                |
| **Depends on**    | P0-11's code is written (`netlify/functions/keepalive.mts`); only the **owner's log check** is outstanding. See "Prerequisites". |
| **Blocks**        | `P7-05-06-admin-screen.md` — §14's system-state panel wants the P6-01 reports once they exist. Not a hard block. |
| **Status**        | Done. P6-00 recorded 2026-09-21 (see `docs/TASKS.md`) |

## Context

Nobody has reported being signed out yet. This phase exists because the current
code turns any failed token refresh into a sign-in wall, which would land at
the worst possible moment — mid-shop, bad signal. Spec §5 promises "you are not
logging in in the store", and under a network failure that promise is not
currently kept.

**Three different causes present identically as "signed out":**

1. **The Supabase project paused.** Free tier, 7 days idle; refresh calls fail
   against a sleeping project. P0-11 (keep-alive every 3 days) is the fix, its
   code is written, and its first run has not been confirmed in the function
   log. Confirm that before concluding anything from P6-01's data.
2. **A transient refresh failure treated as a sign-out by our own code.** This
   is P6-02 and is a bug whatever the telemetry says.
3. **iOS evicting the installed app's storage.** Real but rarest: a home-screen
   app has its own container and is not subject to the 7-day script-writable
   cap that applies to Safari browsing. P6-04 is the cheap hedge.

**What the code does today.**

`src/features/auth/AuthProvider.tsx`:

```ts
supabase.auth.getSession()
  .then(({ data, error }) => { if (error) reportError(…); setSession(data.session); })
  .catch((error: unknown) => { reportError(…); setSession(null); });   // ← a failed read becomes "signed out"

const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
//                                                 ^^^^^^ the event name is thrown away
```

`src/features/auth/AuthGate.tsx`:

```ts
if (session === undefined) return null;
if (session === null) return <SignInPage />;   // ← no distinction between "refresh failed" and "signed out"
if (household.isPending) return null;
if (household.isError) throw household.error;  // ← a 401 here is a crash screen, not a reconnecting state
```

So: a refresh that fails because the radio dropped, or because the project is
asleep, renders the sign-in form over a shopping list the user was halfway
through. And because the event name is discarded, nothing anywhere can tell an
unexpected sign-out from a deliberate one, which is why there is no data.

**That `throw` is the path this phase most has to fix, and it is easy to
miss.** Rendering from a stored session — the whole point of P6-02 — means the
household query can come back 401 against a dead token. `throw` inside a render
reaches `ErrorBoundary`, so the user gets "Something broke" rather than either
the sign-in form or the reconnecting state. Every reconnecting path added below
is worthless while this line stands: it turns the exact scenario P6 exists for
into a crash.

**Two "something is wrong" screens already compete.** `DatabaseGate`
(`src/app/DatabaseGate.tsx`) renders a full-screen "Database paused" when
`noteError` sees a paused project, and it sits **above** the router, so it wins
over anything `AuthGate` would show. A paused project is also the cause that
makes refreshes fail (cause 1), so the two will fire together. Decide the order
explicitly: paused is the more specific and more actionable message, so it
should keep winning — but the reconnecting state must not be a second,
contradictory banner underneath it.

`signOut()` already does the right thing (`scope: 'local'`, with the comment
explaining why) — that is the only signal available for "this sign-out was
ours", and P6-01 needs to make it explicit rather than infer it.

**Related code worth reading before starting**

- `src/lib/useOnlineStatus.ts` and `src/components/OfflineBanner.tsx` — the
  existing offline surface; the reconnecting state should reuse it, not invent
  a second banner.
- `src/features/plans/shopApi.ts:87-135` — P5-06's realtime rejoin handling.
  The same shape of problem, already solved once; match its reporting style.
- `src/lib/report.ts` — `reportError(error, context)`. Secrets are redacted by
  key name; **never** put a token value in the context, only whether one
  existed.
- `src/lib/supabase.ts` — the client's auth options (`persistSession`,
  `autoRefreshToken`, storage).

**Files touched**

- `src/features/auth/AuthProvider.tsx` — event-aware `onAuthStateChange`,
  cold start from the stored session, resume refresh, `storage.persist()`.
- `src/features/auth/AuthProvider.test.tsx` — **new** (there is none today).
- `src/features/auth/AuthGate.tsx` — last-known session, reconnecting state,
  attempted-route capture.
- `src/features/auth/AuthGate.test.tsx` — **new.**
- `src/features/auth/SignInPage.tsx` — consume the captured route after sign-in.
- `src/main.tsx` or `AuthProvider` — the one-line `navigator.storage.persist()`.

## Prerequisites (owner, not the builder)

- **P0-11.** `netlify/functions/keepalive.mts` exists and is scheduled
  `0 9 */3 * *`. The owner confirms the first run in the Netlify function log
  and ticks P0-11 in `docs/TASKS.md`. Until that is confirmed, a paused project
  is still a live explanation for every symptom below.
- **P6-00.** Confirm in the Supabase dashboard that auth settings are not
  expiring sessions on their own, and **write the four values into
  `docs/TASKS.md` under P6-00**:
  1. inactivity timeout (expected: none)
  2. session time-box (expected: none)
  3. refresh-token rotation (enabled / disabled)
  4. refresh-token reuse interval (seconds)

  Rotation plus an iOS webview frozen mid-refresh is the classic way to consume
  a refresh token and never receive its replacement. If rotation is on with a
  short reuse interval, that alone can explain every report and changes what
  P6-02 and P6-03 have to survive.

  **Record the values and change nothing yet.** Supabase's defaults (no
  timeout, no time-box, rotation on, 10 s reuse interval) are fine as they
  stand. Raising the reuse interval would blunt the frozen-webview race, but
  P6-02 and P6-03 attack that race directly and P6-01 will say whether it is
  actually happening. Widening a token-replay window on a hunch is the wrong
  first move.

## Goal

- An unexpected sign-out is reported, with enough context to tell the three
  causes apart, and a deliberate one is not.
- A failed refresh stops meaning "signed out". Cold start renders from the
  stored session; a session lost while offline shows a reconnecting state or
  the app with its existing offline banner.
- Only a real auth rejection or a deliberate `signOut()` reaches `SignInPage`.
- Reopening the installed app after a day does not race a long-expired token
  against the first query.
- Storage is asked to be persistent once, and the answer is logged.
- Signing back in returns the user to where they were, not to `/`.

## Non-goals

- No custom token store, no hand-rolled refresh loop. supabase-js owns
  refreshing; this phase changes how the app **reacts** to it.
- No offline write queue. Check-offs are already optimistic (P2-08); this is
  not the phase that makes the app work fully offline.
- No second auth provider, no magic links, no "remember me" checkbox.
- No change to `signOut()`'s `scope: 'local'` decision — read its comment; it
  exists for a reason.
- Not building the admin-side view of these reports; that is P7-06.

## Acceptance Criteria

### P6-01 — report unexpected sign-outs

- [x] Given `onAuthStateChange` fires `SIGNED_OUT` after the app called
      `signOut()`, when the handler runs, then **no** error is reported.
- [x] Given `onAuthStateChange` fires `SIGNED_OUT` with no preceding
      `signOut()` call, when the handler runs, then exactly one `reportError`
      is emitted carrying `navigator.onLine` and whether a token was still in
      storage — and **never** the token itself.
- [x] Given `TOKEN_REFRESHED`, `INITIAL_SESSION` or `SIGNED_IN`, when they
      fire, then nothing is reported.
- [x] Given a hand-forced refresh failure (see "Implementation notes" for how
      to force one), when it happens, then it produces exactly one report.

### P6-02 — refresh failed ≠ signed out

- [x] Given a stored session and a `getSession()` that rejects, when the app
      cold-starts, then the app renders from the stored session rather than
      resolving to signed-out.
- [x] Given the user is on the shopping screen with an expired access token and
      the device goes offline, when a refresh fails, then the shopping screen
      stays rendered with the existing `OfflineBanner` and the sign-in form is
      not shown.
- [x] Given the token endpoint answers **400 or 401** (a definitive rejection —
      the refresh token is invalid, revoked, or already consumed), when that
      answer arrives, then `SignInPage` is shown immediately, online or not.
- [x] Given the refresh fails **ambiguously** (network error, 5xx, timeout),
      when it fails, then the reconnecting state is shown and kept — there is
      no failure count and no timer that evicts the user.
- [x] Given the reconnecting state, when it renders, then it offers a manual
      "Sign in again" control, so nobody is trapped without also being
      evicted.
- [x] Given `signOut()` was called deliberately, when it completes, then
      `SignInPage` is shown immediately with no reconnecting state.
- [x] Given the session is lost and the cause is unknown, when the gate
      renders, then the user sees a reconnecting state — not a blank screen and
      not the sign-in form.
- [x] Given the household query fails with a 401 or a network error, when
      `AuthGate` renders, then the `ErrorBoundary` is **not** reached — the
      current `throw household.error` becomes the reconnecting state for a
      transient failure, and only a genuine auth rejection reaches
      `SignInPage`. A non-auth error (a real 500, a broken policy) may still
      throw, since that is a fault worth surfacing.
- [x] Given the project is paused, when both gates would render, then
      `DatabaseGate`'s paused screen is what the user sees, and no reconnecting
      banner appears underneath it.

### P6-03 — refresh on resume

- [x] Given the app was backgrounded overnight, when it becomes visible again,
      then a refresh is kicked from a `visibilitychange` handler before the
      first data query runs, and no request goes out with the expired token.
- [x] Given the tab becomes visible while a refresh is already in flight, then
      a second refresh is not started.
- [x] Given the app becomes visible while offline, then the resume refresh
      fails quietly — no sign-out, no error toast.

### P6-04 — persistent storage

- [x] Given a browser that supports it, when the app loads, then
      `navigator.storage.persist()` is called exactly once and its
      granted/denied answer reaches the log.
- [x] Given a browser that does not support it, then nothing throws.

### P6-05 — return to the attempted route

- [x] Given a signed-out visit to `/plan/2026-09-20/shop`, when the user signs
      in, then they land on `/plan/2026-09-20/shop`.
- [x] Given a sign-out mid-shop and a sign-in immediately after, then the
      shopping screen is restored, not `/`.
- [x] Given a sign-in from `/`, then they land on the default screen as today.
- [x] Given a captured route that is not a known route, then the default is
      used rather than a redirect loop.

### All of it

- [x] `npm run lint && npm run typecheck && npm test` pass.
- [x] `e2e/shopping.spec.ts` still passes.

## Edge Cases

- **null/empty:** no stored session at all is a genuine signed-out state and
  must render `SignInPage` immediately — the reconnecting state is for a
  session that existed and was lost, never for a first visit. An empty or
  corrupt storage entry counts as "no stored session".
- **duplicates/idempotency:** `navigator.storage.persist()` once per load, not
  per render — put it outside React state or behind a module-level flag. The
  resume refresh must be idempotent under rapid background/foreground cycling
  (iOS fires `visibilitychange` freely). One unexpected sign-out must produce
  one report, not one per subscriber and not one per retry.
- **concurrency/race:** the classic failure is two refreshes racing and one
  consuming the other's rotated token — exactly what P6-00's rotation values
  tell us about. Do not add a refresh that could race supabase-js's own timer;
  use the library's `refreshSession()` so it serialises internally, and guard
  with an in-flight flag. Also: `AuthGate`'s "last-known session" must not
  resurrect a session the user deliberately signed out of, so the deliberate
  flag has to be set **before** `supabase.auth.signOut()` is awaited.
- **permissions/visibility:** rendering from a stored session means rendering
  the shell with a token the server may later reject. That is acceptable — RLS
  is the authority and every query will fail closed with its own error. It must
  not mean **writing** with a token known to be dead; existing query error
  handling covers this, so change nothing there, but confirm a 401 from a query
  does not silently look like empty data.
  The captured route in P6-05 is user-controlled input: only restore in-app
  paths (starts with `/`, no `//`, no scheme), never an arbitrary URL.

## Output / Deliverables

**API / DB changes**

- None. Nothing in this phase touches Postgres.

**UI changes**

- A reconnecting state in `AuthGate`. Keep it small — the existing
  `OfflineBanner` over the app it already has is preferable to a new full
  screen wherever the last-known session can still render the app. Reserve a
  dedicated screen for "session lost, cause unknown, nothing cached to show".
- `SignInPage` unchanged visually; it gains the post-sign-in redirect.

**Code shape (a sketch, not a mandate)**

```ts
// AuthProvider
let deliberateSignOut = false;          // module scope; set before awaiting signOut()
export async function signOut() { deliberateSignOut = true; … }

supabase.auth.onAuthStateChange((event, next) => {
  if (event === 'SIGNED_OUT' && !deliberateSignOut) {
    reportError(new Error('unexpected sign-out'), {
      scope: 'auth.signedOut',
      online: navigator.onLine,
      hadStoredToken: /* boolean only */,
    });
  }
  if (event === 'SIGNED_OUT') deliberateSignOut = false;
  setSession(next);
});
```

**Test checklist**

`src/features/auth/AuthProvider.test.tsx` (new; mock `@/lib/supabase` and
`@/lib/report` the way the existing feature tests mock their api modules)

- [ ] `SIGNED_OUT` after `signOut()` reports nothing
- [ ] `SIGNED_OUT` without it reports once, with `online` and `hadStoredToken`
      and no token value anywhere in the payload
- [ ] `TOKEN_REFRESHED` / `INITIAL_SESSION` report nothing
- [ ] a rejecting `getSession()` with a stored session yields that session, not
      null
- [ ] `visibilitychange` to visible calls `refreshSession` once; a second
      event while in flight does not
- [ ] `storage.persist()` is called once and its answer is logged; an
      environment without it does not throw

`src/features/auth/AuthGate.test.tsx` (new)

- [ ] no stored session → `SignInPage`
- [ ] session lost while offline with a last-known session → app + offline
      banner, not `SignInPage`
- [ ] deliberate sign-out → `SignInPage`
- [ ] a real auth rejection while online → `SignInPage`
- [ ] the attempted route is captured and restored after sign-in
- [ ] a captured route that is not an in-app path falls back to the default

Manual / device checks (owner or builder on the installed iPhone)

- [ ] background the installed app overnight, reopen: no failed request, no
      sign-in wall
- [ ] turn on airplane mode mid-shop: the list stays, the offline banner
      appears, check-offs still toggle optimistically
- [ ] `storage.persist()`'s answer visible in the log on the installed iPhone

**Rollback notes**

- Entirely client-side. Reverting restores the old behaviour with no data
  consequences.
- The risk of this change is the inverse failure: a genuinely signed-out user
  stuck looking at a reconnecting state forever. The guard is **the status
  code, not a counter**. A 400 or 401 from the token endpoint is the server
  saying the refresh token is dead; that is definitive and goes straight to
  `SignInPage`. Everything else — network error, 5xx, timeout — is ambiguous
  and holds the reconnecting state indefinitely, with a manual "Sign in again"
  control as the way out. A failure counter would guess at what the response
  already states, and would evict somebody on a bad train.
- If P6-02 has to be reverted in a hurry, P6-01's reporting is independent and
  should stay: it is the only source of data on the problem.

## Implementation notes

- **Order:** P6-01 first (it is the instrumentation and it is cheap), then
  P6-02 (the real bug), then P6-03, P6-04, P6-05. One commit each, task id in
  the subject.
- **Forcing a refresh failure by hand**, to satisfy P6-01's done condition:
  with the app open, edit the stored refresh token in
  `localStorage` (key `sb-<project-ref>-auth-token`) to a garbage value and
  wait for the refresh, or block the `/auth/v1/token` request in devtools.
  Record which method was used in the commit message so the next person can
  repeat it.
- **Do not** try to detect "the project is paused" in the client. That is what
  the keep-alive is for, and `src/lib/paused.ts` / `src/app/dbStatus.ts`
  already have a seam for spotting it — read them before adding anything.
- `useHousehold`'s query is keyed on `session?.user.id` and has
  `staleTime: Infinity`; rendering from a stored session keeps that key stable,
  which is what makes the cached shell work. Do not lower the stale time.
- The reconnecting state belongs in `AuthGate`, not in every screen. `AppShell`
  already renders `OfflineBanner` once for the whole app — the same principle.
- Handle `household.isError` **before** adding any reconnecting UI; the throw
  is the load-bearing bug and a one-line fix, and every other change in P6-02
  is invisible until it is gone.

## Open questions

- ~~**How long before giving up?**~~ **Answered:** no bound and no counter.
  400/401 from the token endpoint → `SignInPage` immediately; anything else →
  reconnecting state held indefinitely with a manual "Sign in again" control.
  The one thing to verify while building: that supabase-js actually surfaces
  the status distinctly enough to branch on. If it collapses every refresh
  failure into one opaque error, read the response yourself or treat
  `AuthApiError` (which carries a status) as the definitive case and everything
  else as ambiguous.
- **Whether to show anything at all** when the app renders from a stale
  session and everything is working. Leaning no: silence is correct until a
  request actually fails, and the offline banner already covers the visible
  case.
