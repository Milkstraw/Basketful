# Native iOS — the Capacitor question

`PLAN.md` §40 lists native mobile apps as a non-goal: "A PWA installed to
the home screen covers this." This file is the decision record behind that
line — what the PWA already does, what it cannot do, what a Capacitor wrap
would actually cost, and the one signal that should make us revisit.

Assessed 2026-09-17, against the P4 tree. No tasks follow from it; it exists
so the question does not have to be re-researched from scratch.

## The decision

**Stay a PWA.** Revisit only on the trigger below.

## What already ships

P3-01 delivered the installable app: `public/manifest.webmanifest`
(`display: standalone`, scope `/`), `public/sw.js` caching the shell but
never Supabase or the functions, `apple-touch-icon` and
`apple-mobile-web-app-*` tags in `index.html`, `viewport-fit=cover` with
safe-area insets, 48 px tap targets, and `useWakeLock` in cook mode. P0-10a
confirmed on a real iPhone that the session survives relaunch.

Two things people assume need native and do not:

- **Camera.** `PhotoField.tsx` uses `accept="image/*"`, which gives iOS the
  camera/library picker. A wrap adds nothing.
- **Image resizing.** `src/lib/images/resize.ts` works from a `Blob` via
  `createImageBitmap`, not from an `<img>` pointed at a URL, so canvas
  tainting is not a concern even under a different origin. The
  "same-origin (no canvas taint)" comment at the top of
  `netlify/functions/fetch-image.mts` explains why the proxy exists, not a
  constraint the blob path inherits.

## What the PWA genuinely cannot do

**The share sheet.** Import-by-URL is the app's main entry point, and today
it is copy the link, open Basketful, paste. A share extension would put
Basketful in the iOS share sheet from Safari or Instagram and land straight
on the import review screen. This is the only capability gap that touches
the app's core loop.

Secondary, and weak: an App Store listing (irrelevant for two people). Push
notifications are no longer a reason at all: the installed PWA has had Web
Push since #71, which tells the household when someone adds to a list.

## What a wrap would cost in code

Less than instinct suggests. The React tree, TanStack Query, the realtime
`plan_items` subscription, dnd-kit's touch handling, Tailwind and the
safe-area CSS all carry over untouched, as does every RLS and RPC decision.
The concrete work:

1. **`src/features/recipes/importApi.ts:31`** calls
   `fetch('/.netlify/functions/${name}')` — a relative path. Under
   Capacitor the origin is `capacitor://localhost`, so this needs an
   absolute base URL, and both functions need CORS headers plus an OPTIONS
   preflight branch. Neither `import-recipe.mts` nor `fetch-image.mts` has
   any today; they answer `POST` and 405 everything else.
2. **OAuth.** `AuthProvider.tsx:87,94` use `redirectTo:
   window.location.origin`. Google refuses OAuth inside embedded webviews,
   so sign-in has to go out to `ASWebAuthenticationSession` and deep-link
   back through a custom scheme or universal link. This is the half-day
   that turns into two. `PLAN.md` §8 phase 0 step 5 already flags the same
   redirect hazard for the PWA.
3. **Session storage.** `src/lib/supabase.ts` takes the default
   `localStorage` adapter; a wrap should point it at Keychain-backed
   storage. Overlaps with the P5 work in `docs/TASKS.md`.
4. **Service worker.** `src/lib/registerServiceWorker.ts` should not run in
   the native build — assets are already local and it would only serve
   stale ones.

Call it two days to a build that runs, a week to something on a phone.

## What it would cost forever

This is the part that decides it, not the code.

- **$99/yr** Apple Developer Program, for two users.
- **A Mac in the loop.** Today the pipeline is `git push` → Netlify. iOS
  adds a signed build driven by hand, or another moving part (Codemagic,
  Xcode Cloud) to avoid that.
- **TestFlight builds expire every 90 days.** TestFlight is the sane choice
  over App Store review for a private app, so this becomes a quarterly
  re-upload chore, forever, or the app stops opening.
- **Two artifacts to keep in sync.** A web fix is live in 90 seconds; the
  same fix on the phone waits for a binary.
- Capacitor is well outside the dependencies `PLAN.md` §2 names, so per
  `CLAUDE.md` it needs justifying in the commit.

## The trigger

Live on the installed PWA and watch for one thing: **does copying links
into the import screen become the recurring annoyance?** If yes, a wrap plus
a share extension earns its keep, and by then everything else is proven, so
it is a well-scoped job rather than an open-ended one. If the annoyance
turns out to be something else, that $99/yr and the quarterly upload would
have bought nothing.

## What not to do

A SwiftUI rewrite. Months of work, discards every screen, keeps only the
Postgres schema and the extractors in
`netlify/functions/lib/extract/`. Not defensible for a two-person
household app.
