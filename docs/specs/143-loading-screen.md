# #143 — A loading screen instead of a blank page

|                |                                        |
| -------------- | -------------------------------------- |
| **Issue**      | [#143](https://github.com/Milkstraw/Grocery-List/issues/143) |
| **Spec**       | `PLAN.md` §12 (design), §5 (the auth gate) |
| **Migration**  | none                                   |
| **Depends on** | nothing. Built on one branch with #142 and #144 at the owner's request |
| **Blocks**     | nothing                                |
| **Status**     | Done                                   |

## Context

Opening Basketful shows a blank sand screen until the bundle has downloaded,
the session is known, and the household and profile have loaded.

- **Today:**
  - `index.html:44-45`: `<body>` holds an empty `<div id="root">`. Nothing
    paints until React renders.
  - `src/features/auth/AuthGate.tsx:110,114,131`: `AuthGate` returns `null`
    while the session, the household and the profile are pending, so the
    sign-in screen never flashes for a returning user.
  - `src/App.tsx`: not every screen passes through `AuthGate`. The public
    home page (`/`), `DatabaseGate`'s "Not configured" and "Database paused"
    screens, the error boundary's fallback and the dev `/_tokens` page all
    render outside or above it.
  - `index.html:33-42`: an inline script sets `data-theme` from the stored
    override before first paint. The design tokens themselves
    (`--color-bg-top`, `--color-bg-bottom`) live in `src/index.css`, which
    arrives with the bundle.
  - `createRoot().render()` clears whatever is inside the container on its
    first commit.
- **Files touched:**
  - `index.html`: the splash markup and its CSS, as a sibling of `#root`.
  - `src/app/splash.ts` (new): `holdSplash()` returns its own release,
    `splashReady()` marks the first commit, and the dismissal. Browser
    helper, not pure logic.
  - `src/app/SplashHold.tsx` (new): the component that holds while mounted.
  - `src/app/splash.test.tsx` (new).
  - `src/app/inSync.test.ts` (new): the splash's colours against the tokens.
  - `src/App.tsx`: dismisses the splash after the first commit unless held.
  - `src/features/auth/AuthGate.tsx`: its three `return null` branches hold
    the splash.
  - `e2e/splash.spec.ts` (new).

## Goal

- The first paint of a cold start is the splash: the olive tile with the
  white basket, centred on the page gradient, breathing gently.
- "Getting the list ready" fades in under it only if loading passes 1 s.
- The splash stays until the app knows what to show, then fades out.

## Non-goals

- A progress bar or percentage.
- Changing the skeleton screens or the screen entrance (#142).
- Caching or speeding up the session and household queries.

## Acceptance Criteria

- [ ] Given a cold start, when the HTML arrives and before any JS has run,
      then the splash is painted. Test: `e2e/splash.spec.ts` blocks the
      bundle and finds the splash.
- [ ] Given the splash is showing, when 1 s passes and the app is still
      loading, then "Getting the list ready" fades in; given the app is
      ready sooner, then the line never appears. The delay is a CSS
      animation delay. Test: e2e (the line's computed animation delay, and
      its opacity before and after).
- [ ] Given `AuthGate` resolves to any destination (sign-in, reconnecting,
      waiting, the name step, the app), when it first renders that
      destination, then the splash fades out over 240 ms while scaling to
      0.92 and is removed from the DOM. Test: `splash.test.ts`,
      `AuthGate.test.tsx`.
- [ ] Given a screen that never passes through `AuthGate` (the home page,
      "Database paused", "Not configured", the error fallback), then the
      splash is dismissed on the app's first commit. Test: `splash.test.ts`
      and e2e on `/`.
- [ ] Given the splash has been dismissed, then it never comes back in that
      page load, and it never covers an interactive screen: it takes no
      pointer events while fading. Test: `splash.test.ts`.
- [ ] Given a returning signed-in user, then the sign-in screen still never
      flashes between the splash and the app. Test: existing `AuthGate`
      tests stay green; the gate still renders nothing of its own while
      pending.
- [ ] Given reduced motion, then the tile does not breathe and the splash
      fades out over 160 ms without scaling. Test: e2e with
      `reducedMotion: 'reduce'` (computed animation name), `splash.test.ts`.
- [ ] Given dark mode (the OS setting, or the stored override), then the
      splash uses the dark page background. Test: e2e with
      `colorScheme: 'dark'`.
- [ ] Given the splash markup, then it uses no emoji, its basket is an
      inline Lucide-style SVG, and it is hidden from assistive tech except
      for one status message, "Loading". Test: e2e.

## Edge Cases

- **null/empty:** `document.getElementById('splash')` missing (tests, a
  stale cached `index.html` from before this change): every helper is a
  no-op.
- **duplicates/idempotency:** StrictMode runs effects twice; a hold released
  twice, or a dismissal asked for twice, does nothing the second time.
- **concurrency/race:** the hold is counted. `AuthGate`'s hold registers in
  a layout effect, which runs before `App`'s (children first), so the first
  commit sees it. A later re-hold after dismissal is ignored.
- **permissions/visibility:** none; the splash is static markup.
- **JS disabled or the bundle fails to load:** the splash stays, with its
  line. That is no worse than today's blank page and is out of scope.

## Output / Deliverables

- **API / DB / UI changes:** UI only. The splash in `index.html`; no change
  to any screen.
- **Test checklist:** `src/app/splash.test.ts`, `e2e/splash.spec.ts`,
  existing `AuthGate` tests.
- **Rollback notes:** revert the commit. The service worker serves the new
  `index.html` on its next update, as with any release.

## Implementation notes

- The splash is a **sibling** of `#root`, fixed over the page. Inside
  `#root` React would remove it on the first commit, while `AuthGate` is
  still rendering nothing.
- Its CSS is inline in `index.html` and repeats the two page-gradient
  colours with `light-dark()`, plus `color-scheme` rules for
  `data-theme`. The values must be kept in step with `src/index.css` by
  hand, the same trade the theme script already makes.
- Dismissal is inverted from the issue's wording so one rule covers every
  route: after the first commit the splash goes **unless something holds
  it**. `AuthGate` renders `<SplashHold />` instead of `null`.
- `prefers-reduced-motion` is handled in the inline CSS; the helper removes
  the node on `animationend`/a timeout, whichever is first, so a browser
  that never fires the event cannot strand it.
- e2e runs against a built preview (`npm run e2e:serve`), so the bundle to
  block is `**/assets/*.js`.

## Open questions

- None. Assumption recorded: the splash also shows, briefly, on the public
  home page, since it is in the one `index.html` every route is served
  from. It goes on the first commit there.
