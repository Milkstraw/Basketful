# P8-03 / P8-04 — The public home page and its generated screenshots

|                   |                                                     |
| ----------------- | --------------------------------------------------- |
| **Phase / tasks** | P8 — P8-03, P8-04                                   |
| **Spec**          | `PLAN.md` §15, §1 (non-goals), §5, §12, §13         |
| **Depends on**    | `P8-01-02-home-page-groundwork.md` — **both** halves must be merged and P8-01 device-verified first |
| **Blocks**        | nothing                                             |
| **Status**        | P8-03 done; P8-04 done (manual device checks pending) |

## Context

The site has no public face. Everything sits behind `AuthGate`, `/` resolves to
`/recipes` (`src/App.tsx`'s catch-all `<Navigate to="/recipes" replace />`),
and a visitor who was sent the link meets a sign-in form with no explanation of
what they are signing in to. §13 notes the same absence from the other end:
"this app has no public content for its crawler".

**What it is.** One page at `/`, **outside `AuthGate`**, saying what Basketful
is, who it is for, and what using it looks like. A signed-in visitor at `/` goes
to `/recipes` instead, so the page is only ever seen by people who are not
members.

**Content, in order** (§15, and this ordering is the spec):

1. What it is, in a sentence naming the actual job: plan the week's meals, get
   one grocery list split by store, shop from your phone.
2. Three or four things it does, each with a screenshot: import a recipe from a
   URL, plan the week, the merged list grouped by aisle, shopping mode with
   both phones in sync.
3. What it is not: no nutrition, no ads, no social feed, one meal a day. §1's
   non-goals read as features on a landing page.
4. Access. Sign-ups are open but every account waits for approval (§5), so the
   call to action is **request access**, not "sign up free" — otherwise the
   page promises what the next screen takes away. This is the page that fills
   the queue §14 drains.

**Screenshots are generated, not hand-captured.** Hand-captured images rot: the
first redesign leaves the landing page advertising a UI that no longer exists,
and nobody re-shoots them. A Playwright script captures them into
`public/screenshots/` from the demo household, **run on demand rather than in
CI**. Generated ones break visibly instead. The images are committed and
production serves those static files, never reading the demo household — which
is why the demo household is local-only
(`P8-01-02-home-page-groundwork.md`).

**What exists**

- `playwright.config.ts` — `testDir: 'e2e'`, one `mobile` project
  (`devices['iPhone 13']`), `baseURL` from `BASE_URL` or
  `http://localhost:5173`, and a `webServer` running `npm run dev:local`
  against the local Supabase stack.
- `e2e/recipes.spec.ts`, `e2e/shopping.spec.ts` — the existing flows, including
  how they sign in against the local stack (the dev-only anonymous test
  sign-in, `LOCAL_TEST_SIGNIN` in `AuthProvider.tsx`, joined to the seeded
  household by `supabase/seed.sql`'s `dev_join_seed_household` trigger). The
  shots script does **not** use that sign-in: it signs in as the demo
  household's own dev user with `signInWithPassword`, because the anonymous
  user belongs to the other seeded household.
- `public/sw.js` — navigations are **already network-first** with a cached-shell
  fallback, and the shell cache holds `'/'`. That mostly satisfies §15's
  "fetched network-first so a redesign is not stuck behind a cached app shell",
  but `'/'` in `SHELL_ASSETS` now means the marketing page, which is worth a
  second look (see Implementation notes).
- `src/App.tsx` — where the route goes. `src/index.css` — §12's tokens,
  including the dark-mode branch.
- `src/components/LogoMark.tsx` — the basket mark.
- `docs/design/mockups/*.dc.html` — the visual language to stay inside.

**Files touched**

- `src/features/home/HomePage.tsx` — **new.**
- `src/features/home/HomePage.test.tsx` — **new.**
- `src/App.tsx` — the `/` route, outside `AuthGate` **and** outside
  `DatabaseGate`; see Output / Deliverables for the restructure.
- `scripts/shots.ts` (or `e2e/shots.spec.ts`) — **new.** The capture script.
- `package.json` — `"shots"` script.
- `public/screenshots/` — **new**, five generated images, committed.
- `public/sw.js` — possibly, see Implementation notes.
- `.prettierignore` / `eslint.config.js` — if the generated directory needs
  excluding.

## Goal

- A signed-out visitor at `/` reads what the app is, sees current screenshots,
  and has one obvious next step: request access.
- A signed-in visitor at `/` never sees it; they land on `/recipes`.
- The installed app still opens on the library (P8-01, already shipped).
- Re-running one command after a UI change updates every image.

## Non-goals

- No tracking, no analytics, no cookie banner — §15 is explicit, and a cookie
  banner is a thing to avoid needing, not a thing to add well.
- No live interactive demo. §15: it would beat screenshots and is not worth the
  RLS carve-out it needs.
- No blog, no changelog, no pricing page. §13's monetization ideas are "LATER,
  do not build".
- No new dependency. Playwright is already a devDependency; the page is React
  and Tailwind like everything else.
- No CMS, no content in the database. The copy lives in the component.
- Screenshots are **not** generated in CI. On demand, by hand, when the UI
  changes.
- No emoji. Lucide icons only (§12).

## Acceptance Criteria

### The capture script (P8-03)

- [ ] Given the local stack and a dev server, when `npm run shots` runs, then
      `public/screenshots/` contains five images at phone width: library,
      import preview, plan, list, shopping mode.
- [ ] Given the import-preview capture, when it runs, then it drives the URL
      box with a **stubbed** `import-recipe` response and captures the filled
      preview — the preview is a mid-flow state, not a page the seeded data
      can be navigated to.
- [ ] Given the script, when it runs, then it signs in as the demo household's
      dev user and captures that household's data, not the developer's own.
- [ ] Given a `BASE_URL` pointing anywhere other than the local stack, when the
      script runs, then it fails loudly rather than capturing real data.
- [ ] Given a UI change, when `npm run shots` is re-run, then the images change
      and the diff is visible in git.
- [ ] Given CI, when it runs, then `npm run shots` is **not** part of it.
- [ ] Given the script run twice with no UI change, then the images are stable
      enough not to produce a diff on every run (fixed viewport, fixed demo
      week, fonts loaded, animations disabled).
- [ ] Given the produced images, when their total size is checked, then the
      page's image payload is well under a megabyte — §15: "sized so the page
      is not a several-megabyte download".

### The page (P8-04)

- [ ] Given a signed-out visitor at `/`, when the page loads, then all four
      content blocks of §15 are present in that order and the call to action
      reads "request access".
- [ ] Given a signed-in visitor at `/`, when the page loads, then they are
      redirected to `/recipes`.
- [ ] Given the page, when it renders, then it is **outside** `AuthGate` — no
      session query blocks the first paint for an anonymous visitor.
- [ ] Given the Supabase project is paused, when a signed-out visitor loads
      `/`, then they read the marketing page — **not** `DatabaseGate`'s
      "Database paused" screen. The page needs no database and must never show
      a stranger an operational error.
- [ ] Given "request access", when it is tapped, then it leads to the existing
      sign-up path, and the copy says the account waits for approval before it
      is asked for.
- [ ] Given the screenshots, when the page loads, then they are lazy-loaded
      (`loading="lazy"`) and carry explicit `width`/`height` so nothing shifts.
- [ ] Given the page at 390 px and at desktop width, in **both** themes, then
      it reads correctly and nothing overflows horizontally.
- [ ] Given the page, when an axe accessibility check runs, then it passes:
      one `h1`, images with alt text describing the screen, contrast from §12's
      tokens.
- [ ] Given a redesign, when the app shell is cached by the service worker,
      then `/` is still fetched network-first and the visitor sees the new page.
- [ ] Given the installed iPhone app, when it is launched, then it still opens
      on the library (P8-01 regression check).
- [ ] `HomePage.test.tsx` covers the signed-out and signed-in cases.
- [ ] `npm run lint && npm run typecheck && npm test` pass;
      `npm run test:e2e` still passes.

## Edge Cases

- **null/empty:** a missing screenshot file must degrade to a captioned gap,
  not a broken-image icon over the copy. Decide how (a wrapper with a
  background and the alt text) and keep it two lines.
- **duplicates/idempotency:** `npm run shots` overwrites the five files by
  fixed names; it never appends or timestamps. Re-running is safe and produces
  the same names.
- **concurrency/race:** the script needs the dev server and the local Supabase
  stack up. Fail with a clear message when either is missing rather than
  capturing five screenshots of an error screen — a green run that wrote
  garbage is the worst outcome here.
- **permissions/visibility:** the script signs in as the demo household's
  dedicated local dev user (P8-02). That user and that household exist only on
  the local stack, so nothing here creates a production surface and the
  service-role key never goes near a browser. If the script is ever pointed at
  a hosted `BASE_URL`, it will find no demo household and must fail loudly
  rather than capturing somebody's real data — guard on the expected household
  id.
  The page itself is public and must expose nothing: no household names, no
  emails, no real user's data — the screenshots are of the demo household and
  that is the only data on the page.

## Output / Deliverables

**UI changes**

- `src/App.tsx`'s restructure is **already done** — landed ahead of this task
  so that a change to the app's root wiring was proved against the whole suite
  on its own, rather than tangled up with a new page. `DatabaseGate` is now a
  layout route wrapping the app's routes instead of the whole tree, so adding
  `<Route path="/" element={<HomePage />} />` outside it is all that remains.
  The reasoning, for whoever reads it later:

  Before, the nesting was:

  ```
  ErrorBoundary > DatabaseGate > QueryClientProvider > AuthProvider > BrowserRouter > routes
  ```

  `DatabaseGate` sits above the router, so its "Database paused" screen would
  replace the marketing page for a stranger who clicked the link — on the one
  page in the app that touches no database. Move the router up so the public
  route renders outside it:

  ```
  ErrorBoundary > QueryClientProvider > AuthProvider > BrowserRouter
      "/"            → HomePage                    (no DatabaseGate)
      everything else → DatabaseGate > AuthGate > …
  ```

  This is safe because `src/lib/supabase.ts` substitutes placeholder URL and
  key when the env vars are missing, specifically so nothing throws at module
  scope — so `AuthProvider` outside `DatabaseGate` still constructs, and
  `useSession()` only reads storage. All 765 Vitest tests passed unchanged
  after the move, including `pausedIntegration.test.tsx`.

  Both of `DatabaseGate`'s states are now route-scoped, rather than splitting
  "paused" from "not configured" as first sketched. Splitting them was one
  component in two places for no gain: a build shipped without its variables is
  broken for everybody and cannot reach a correct deploy, and a public page
  that still renders under a misconfigured build is the better outcome anyway.

  The route itself:

  ```tsx
  {/* Public, outside AuthGate and DatabaseGate (spec 15). */}
  <Route path="/" element={<HomePage />} />
  ```

  It sits **before** the catch-all; the catch-all
  `<Navigate to="/recipes" replace />` stays for everything else.

- `HomePage`: reads `useSession()`. `undefined` (still reading storage) renders
  the page rather than blocking — an anonymous visitor should not wait on a
  session read. A real session renders `<Navigate to="/recipes" replace />`.
  Four sections, §12 tokens, Lucide icons, one `h1`, no emoji, usable at 390 px
  and at desktop width in both themes.

**Script**

- `package.json`: `"shots": "playwright test e2e/shots.spec.ts --project=mobile"`
  (or a standalone `scripts/shots.ts` run with `tsx`/`node --experimental-strip-types`
  — whichever needs no new dependency).
- Fixed viewport (the `mobile` project's iPhone 13 is right — §15 says phone
  width), animations disabled
  (`prefers-reduced-motion` is already handled in `src/index.css` for P4;
  emulate it so the captures are not mid-transition), fonts awaited.
- Five named files: `library.png`, `import.png`, `plan.png`, `list.png`,
  `shopping.png` — or `.webp` if the size budget needs it.
- A header comment saying what has to be running and why the script is not in
  CI.

**Test checklist**

`src/features/home/HomePage.test.tsx`

- [ ] signed out: the four blocks render, in order, with "request access" as
      the call to action
- [ ] signed in: renders a redirect to `/recipes`, and none of the page's copy
- [ ] with the paused flag set (`src/app/dbStatus.ts` exposes `resetDbStatus`
      for tests), `/` still renders the page while another route renders the
      paused screen
- [ ] session still loading: the page renders rather than blocking
- [ ] each screenshot `img` has alt text, `loading="lazy"`, and explicit
      dimensions
- [ ] an axe check over the rendered page passes (use whatever axe helper the
      repo can run without a new dependency; if there is none, do the check by
      hand at 390 px and say so in the commit message)

Manual

- [ ] 390 px and desktop, light and dark: read the whole page
- [ ] with the service worker installed and a previous deploy cached: load `/`
      and confirm the new page appears
- [ ] the installed iPhone app still opens on the library

**Rollback notes**

- Reverting the `/` route sends `/` back to the catch-all redirect. Safe, with
  one caveat: **P8-01 must not be reverted with it**. `start_url: "/recipes"`
  is correct whether or not the marketing page exists, and reverting it after
  installs exist sends them somewhere else.
- The committed screenshots are static assets; removing the page leaves them
  orphaned but harmless. Delete them in the same revert.
- The service worker's shell cache holds `/index.html` for every route, so a
  reverted page can be served from cache to an installed app until its next
  successful navigation. Network-first makes that a one-load problem, not a
  stuck one.

## Implementation notes

- **Four of the five screenshots are a page you can navigate to; the import
  preview is not.** It only exists after a fetch returns, so that capture has
  to `page.route('**/.netlify/functions/import-recipe', …)` and fulfil a fixed
  payload, exactly as `e2e/recipes.spec.ts` already does — copy that block
  rather than inventing one, and use a recipe that is not in the demo
  household so the preview does not trip the dedupe flow. A fixed payload also
  makes that screenshot deterministic, which a live fetch would not be.

- **Order:** the script before the page. Real screenshots make the page's
  layout decisions concrete, and a page built around placeholder boxes gets
  laid out wrong.
- **The service worker's `SHELL_ASSETS` includes `'/'`**, which now means the
  marketing page. Navigations are already network-first so a visitor gets the
  current page, but the precached `'/'` entry is now a copy of a page the app's
  own users never see. Check whether it should be `'/recipes'` instead — the
  offline fallback for an installed app should be the app shell, not the
  landing page. This is a real decision, not a cleanup; make it deliberately
  and explain it in the commit message.
- Keep the copy in the component as plain JSX. No `content.ts`, no MDX, no
  i18n scaffolding — one page, one language, one reader.
- The "what it is not" block (§15 item 3) is the one most likely to be written
  apologetically. §1's non-goals are features here: "No nutrition tracking. No
  ads. No feed. One meal a day, because that is how you actually eat."
- `LogoMark` and §12's type scale already exist; the page should look like the
  app, not like a separate marketing site.
- Image format: prefer `.webp` at a quality that keeps all five under a few
  hundred KB total. `public/` is served by Netlify directly, so nothing needs
  building.

## Decisions made while building P8-03

- The images are `.jpg`, not `.png` or `.webp`. The iPhone's WebKit cannot
  write webp, the Chromium that can is not installed here and a browser
  download was not approved, and a PNG set is over the size budget. Five JPEGs
  at 2x, quality 80, total about 400 KB.
- A separate `playwright.shots.config.ts` and `npm run shots`, with
  `shots.spec.ts` in `testIgnore` for the main config, so `npm run test:e2e`
  never rewrites the images.
- The clock is fixed with `page.clock.setFixedTime` at 2026-09-20 10:00, so the
  plan reads "This week" on every run. This settles the demo-week question:
  no shifting of `week_start` needed.
- "List" is the shop page at the top; "shopping mode" is the same page scrolled
  to the lower aisles. They are one route in the app.

## Decisions made while building P8-04

- The hero uses `library.jpg`, so all five captured images are used and the
  page has four feature blocks (import, plan, list, shopping mode).
- "Request access" links to `/recipes?mode=sign-up`. AuthGate shows the sign-in
  form at any app route, and `SignInPage` now opens on its sign-up mode for
  that query. The approval wait is stated in the access block before the tap.
- The service worker is unchanged. Navigations already fall back to
  `/index.html`, and `/` and `/index.html` are the same client-rendered shell,
  so the precached `'/'` is not a copy of the marketing page. Nothing to move.
- No axe library is installed, so the accessibility check is by hand: one `h1`,
  named landmarks, alt text on every image, and body text in `ink` rather than
  `muted` (muted is under 4.5:1 on the sand background).
- Every screenshot is `loading="lazy"`, including the hero; a lazy image in the
  viewport loads immediately.

## Open questions

- ~~**How the capture script reads the demo household.**~~ **Answered:** the
  demo household lives in `supabase/seed.sql`, local stack only, with its own
  dedicated dev user as its single member (see
  `P8-01-02-home-page-groundwork.md`). The script signs in as that user with
  `signInWithPassword`. No service-role key near a browser, no production RLS
  carve-out, and no demo rows in the hosted project at all. Note the user must
  belong to **exactly one** household — `useHousehold()` does
  `.limit(1).maybeSingle()` with no ordering, so a second membership makes the
  screenshots nondeterministic.
- **The demo week's date** (`P8-01-02`'s open question). If the plan screenshot
  must read "This week", the script shifts the demo plan's `week_start` before
  capturing and puts it back after — or the capture simply shows a dated week,
  which is honest and simpler. Prefer the simpler one unless it looks wrong.
- **Five screenshots, four content blocks.** §15 item 2 asks for "three or four
  things it does"; P8-03 asks for five images. Pick four for the page and keep
  the fifth captured — or capture only what the page uses. Decide when the page
  is laid out.
