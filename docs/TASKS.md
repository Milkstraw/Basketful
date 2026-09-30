# Basketful — build tasks

> **Frozen.** This is the record of phases 0–8. New work is tracked as GitHub
> Issues — see "How work flows" in `CLAUDE.md`. Do not add tasks here.

Ordered. Each task has a done condition. Tick the box in the commit that
completes it. Spec references are to `PLAN.md`.

## P0 — Foundations

- [x] **P0-00 (owner)** Create the Supabase project, the Netlify site linked
      to this repo, the Google OAuth client (spec §8 phase 0 checklist), and
      optionally a Sentry project. Put `VITE_SUPABASE_URL`,
      `VITE_SUPABASE_ANON_KEY` in Netlify build env; `SUPABASE_URL`,
      `SUPABASE_SERVICE_ROLE_KEY` in the functions
      env. Done when the builder can read them from `netlify env:list`.
- [x] **P0-01** Scaffold Vite + React 19 + TypeScript + Tailwind v4 + React
      Router 7 + TanStack Query v5; ESLint, Prettier, Vitest, Playwright.
      `npm run lint`, `typecheck`, `test` all pass on an empty app. Done when
      CI (GitHub Actions) runs them on push and Netlify deploys the shell.
- [x] **P0-02** `netlify.toml` with SPA redirect and functions dir. Done when
      a deep link like `/recipes/abc` serves the app on the deploy preview.
- [x] **P0-03** Design tokens as CSS variables and Tailwind theme from spec
      §12 (colors, aisle tints, card tints, radii, type scale). Self-host
      Outfit via `@fontsource/outfit`. Done when a storybook-free
      `/_tokens` dev route renders every token swatch and type step.
- [x] **P0-04** shadcn/ui installed and restyled: Button (pill), Sheet,
      Tabs, Checkbox (28 px circle), Badge, Input, DropdownMenu, Dialog,
      Toast, Skeleton. Done when each renders on the `/_tokens` route
      matching §12.
- [x] **P0-05** App shell: floating pill nav (4 tabs), top bar with logo
      mark and circle buttons, page container (24 px gutters, 720 px max on
      desktop, left rail on desktop). Done when all four tab routes render
      empty states.
- [x] **P0-06** Migration 0001: `households`, `household_members`,
      `user_settings`, `stores`, `updated_at` trigger, RLS helper
      `is_household_member(household_id)`. Done when pgTAP/Vitest DB tests
      for cross-household isolation pass.
- [x] **P0-07** Migration 0002 (variant uniqueness uses NULLS NOT
      DISTINCT; `source_url_normalized` carries the unique index):
      `recipes`, `recipe_versions`,
      `recipe_ingredients`, `recipe_view_prefs`, `tags`, `recipe_tags`,
      `ingredient_catalog` with RLS per spec §3 and §4.6 (locked-original
      trigger, user-scoped version visibility). Done when the §10 database
      tests for versions pass.
- [x] **P0-08** Migration 0003: `plans`, `plan_days`, `plan_recipes`,
      `plan_items` (added to the `supabase_realtime` publication in the
      same migration); storage bucket `recipe-images` with path-prefix RLS
      on `storage.objects`.
- [x] **P0-09** Seed migration `0004_seed.sql`: one household, global tag
      vocabulary with synonyms (§4.2), stores Winco (default) and Costco with
      default aisle order, default catalog (staples, common aliases,
      purchase units from §4.7). `default_servings = 4`.
- [x] **P0-10** Google sign-in via Supabase Auth with sign-ups left on;
      session persistence; the "not part of a household" screen. Done when
      both owners sign in on phones on the deploy URL and their user ids
      are in `0005_household_members.sql`.
- [x] **P0-10a (owner + builder)** Install the deploy to an iPhone home
      screen and sign in from inside the installed app. Done when the
      session persists across relaunch. If the redirect does not return
      into the app, fix per spec §8 phase 0 step 5 before continuing.
- [ ] **P0-11** Keep-alive as a Netlify scheduled function (every 3 days,
      one trivial select). Not GitHub Actions. Done when the first run
      shows in the function log.
- [x] **P0-12** Sentry (or console fallback) wired into the app and both
      functions, release tagged by commit SHA.
- [x] **P0-12a** Error reporting hardened: one structured JSON line per
      error with secrets redacted, `@sentry/react` loaded lazily when
      `VITE_SENTRY_DSN` is set, and reporting wired into the TanStack Query
      and mutation caches, the auth calls, and keepalive. Done when a thrown
      error produces one redacted JSON line carrying the release tag.
- [x] **P0-13** `README.md` setup steps verified by a fresh clone.

## P1 — Recipes

- [x] **P1-01** `lib/ingredients/parse.ts` on `parse-ingredient` with the
      section-header, optional, "salt and pepper", and "juice of" rules.
      Done when every §10 parse test passes.
- [x] **P1-02** `lib/ingredients/normalize.ts` (singularize, strip prep,
      alias lookup). §10 tests pass.
- [x] **P1-03** `lib/units.ts`: families, conversions, largest-whole-unit
      display, mixed-number formatting with eighth/third snapping so
      3 × ⅓ renders "1". §10 unit tests pass.
- [x] **P1-04** `features/tagging/dictionaries.ts` and `detect.ts`
      (structured data, title synonyms, ingredient rules, absence-derived
      diets, suppression). §10 tagging tests pass.
- [x] **P1-05** RPC `save_recipe_version` (create recipe + original, or
      upsert variant; replace ingredients atomically; run nothing else).
      DB test passes.
- [x] **P1-06** Manual entry form (§4.3) with live parsed preview and tag
      chip pickers; creates recipe, original version, ingredients, tags.
- [x] **P1-07** `extract/jsonld.ts`: `@graph`, `@type` arrays, instruction
      shapes, yield shapes, image shapes, header lines. Fixtures saved under
      `__fixtures__/` from the ten sites in spec §8. Tests pass.
- [x] **P1-08** `extract/microdata.ts` and `extract/heuristic.ts` with
      `confidence` levels; image fallback chain (`og:image`,
      `twitter:image`, `image_src`).
- [x] **P1-09** `netlify/functions/import-recipe.ts`: JWT verification, SSRF
      guard, timeouts, size cap, redirect re-check, content-type check.
      Returns parsed recipe + `import_snapshot`. §10 SSRF tests pass.
- [x] **P1-10** `netlify/functions/fetch-image.ts` (JWT, SSRF guard, 8 s
      abort, 5 MB cap, image/* only, returns bytes) plus
      `lib/images/resize.ts` (canvas resize to 1600 px, JPEG 0.82) and the
      client upload that sets `image_path`. No `sharp`. Non-fatal failure
      path. §10 tests pass.
- [x] **P1-11** Import preview screen: URL box, fetch, editable preview,
      image swap, dedupe flow ("open existing" / "re-import"), save.
- [x] **P1-12** Recipe detail (§4.3): version switcher, servings stepper
      (default 4), tags, ingredients by section, steps, source link icon
      opening a new tab, cooked stats, Add to this week, Archive, Re-detect
      tags. Signed-URL image loading with a week's cache.
- [x] **P1-13** Recipe edit (§4.6): edit opens from the viewed version;
      "Update original" only for unlocked manual originals by the author;
      "Save as our version" upserts the household variant; delete variant
      with confirm.
- [x] **P1-14** Library (§4.1): tinted cards with thumbnail, search via
      `search_text`, six filter families with URL-backed state, sort menu,
      chips row, favorites, archived toggle.
- [x] **P1-15** Custom tags in the "Other" family from the edit screen.
- [x] **P1-16** Export everything as JSON (images come in P3).
- [x] **P1-17** Playwright smoke: sign in → import URL → save → appears in
      library with tags; edit → save as our version → switcher shows both →
      filter finds it.

## P2 — Plan and list

- [x] **P2-01** Plan screen (§4.5): seven day rows from the user's week
      start (dates as `YYYY-MM-DD` strings, local time, never
      `toISOString`), `plan_days` toggles with notes, Unscheduled bucket, recipe
      cards with servings and version, header counts.
- [x] **P2-02** `features/plans/move.ts` + RPC `move_plan_recipe`; dnd-kit
      drag with 250 ms hold; "Move to…" and up/down menu fallback. §10 move
      tests pass; works on a phone without scrolling the page.
- [x] **P2-03** Add-to-week flow from library and from a day row's "+"
      (library in picker mode), with the servings stepper.
- [x] **P2-04** Copy last week; active-plan rule for quick-add; "How was
      it?" thumbs on past days.
- [x] **P2-05** `lib/ingredients/merge.ts`: scaling, staples flagged,
      optional flag, store assignment, unit merging, purchase hints,
      sources array. §10 merge tests pass.
- [x] **P2-06** RPC `generate_plan_items` implementing the regeneration
      rules (preserve checks and manual rows). §10 regeneration tests pass.
      Auto-runs on plan changes; "list out of date" banner.
- [x] **P2-07** Shopping screen (§4.8): store tabs with remaining counts,
      aisle cards tinted per §12, staples summary, row anatomy with link
      icon, quick-add per store, long-press sheet with category and store
      pickers writing back to the catalog.
- [x] **P2-08** Realtime subscription on `plan_items` with optimistic
      toggles, retry, undo toasts, and echo suppression for items with a
      pending local mutation.
- [x] **P2-09** Item sources page (§4.8) with per-recipe rows linking to
      `/recipes/:id?version=`.
- [x] **P2-10** Finish shopping: status `done`, RPC `finish_plan`
      (idempotent cooked stats), roll-over of unbought items.
- [x] **P2-11** Metric display setting with display-time conversion.
- [x] **P2-12** Playwright smoke: two onion recipes → list shows 2 with link
      icon → sources page → recipe detail → source icon present/absent;
      check-off survives reload; second phone sees the check within 2 s.

## P3 — Polish

- [x] **P3-01** PWA manifest with the basket icon at 512 and 192 px,
      service worker for the app shell, install prompt copy. The manifest
      itself, its `scope`, and the iOS meta tags landed early, because
      without them iOS opened non-entry routes in a browser view; the
      icons, service worker, and install copy are what remain.
- [x] **P3-02** Settings screen: week start, unit system, stores (add,
      rename, reorder, default, per-store aisle order), staples, catalog
      editor with purchase units, default servings, dark mode override,
      export/import, sign out.
- [x] **P3-03** Photo upload from the phone (canvas resize, direct upload,
      replace, remove).
- [x] **P3-04** Cook mode (§7 screen 9) with wake lock.
- [x] **P3-05** "What's different" side-by-side for variants.
- [x] **P3-06** Export includes images as a zip; import restores into an
      empty household.
- [x] **P3-07** Dark mode values derived per §12 and contrast-checked.
- [x] **P3-08** Empty, loading, error, and offline states audited on every
      list screen per §12.
- [x] **P3-09** Curated Basketful recipes (§8 Phase 3): migration allowing
      `recipes.household_id` null for global rows, with a read-only RLS
      policy for any authenticated user; seed migration with the curated
      set; a "Basketful" filter in the library; "Add to our library" copies
      the recipe into the household through `save_recipe_version`. Done when
      a household member can add a curated recipe, edit their copy, and the
      global row is unchanged; DB test proves nobody can write global rows.

- [x] **P3-10** Rearrange sheet (§4.5): the plan's day rows stop dragging and
      the card becomes a link with its photo; "Rearrange" beside "Generate
      list" opens the week as night slots with drag-and-drop and a
      tap-to-place fallback. Migration `0022_plan_rearrange.sql` adds
      `swap_plan_recipes` for a night that already has its meal and
      `p_turn_day_on` for a night that is off. Done when the pure move, swap,
      and drop rules have Vitest tests, the sheet has its own, and
      `supabase test db` passes the new pgTAP file.
- [x] **P3-11** Plan is current when "Add to this week" returns to it from
      picker mode (P2-03). `useAddToWeek` and the shared plan invalidation use
      `refetchType: 'all'`: the plan and grocery-list queries are unmounted
      during those writes, so the default `'active'` only marked them stale and
      the screen came back on the pre-add cache for a round trip. Done when a
      test asserts the plan's contents at the moment picker mode returns,
      without waiting for a refetch.
- [x] **P3-12** Email sign-up with owner approval (§5). Migration
      `0023_account_approvals.sql`: `account_approvals` filled by a trigger on
      `auth.users`, `seed_household`, and `create_household`. Done when
      `supabase test db` passes the new pgTAP file (pending accounts refused,
      one household per account, starter data, isolation).
- [x] **P3-13** Sign-in screen with email/password and sign-up; no-household
      screen shows waiting-for-approval or create-household; Netlify fetchers
      require household membership. Done when `e2e/signup.spec.ts` passes on
      the local stack: sign up → approve → create household → sign back in.

## P4 — Motion

Design decisions and token values live in `docs/design/motion.md`; the
prototype is `docs/design/motion-prototype.html`. `PLAN.md` §12 is silent on
motion, so that file is the spec for this phase.

- [x] **P4-01** Motion tokens in `src/index.css` (`--motion-enter-*`,
      `--motion-exit-*`) and the `rise` / `depart` keyframes, including the
      `prefers-reduced-motion` branch. Done when `/_tokens` shows them and a
      hand-marked element animates.
- [x] **P4-02** `src/app/motion.ts`: `transitionDirection(from, to)` and
      `exitDuration(itemCount)`, pure, with Vitest covering the tab order,
      pushes and pops, same-path no-ops, and the stagger caps.
- [x] **P4-03** `src/app/PageTransition.tsx` wrapping the `AppShell` outlet:
      holds the outgoing location until its exit finishes, commits the new
      route, numbers the items, resets scroll, blocks taps while leaving.
      Add `data-motion-group` to the library grid, the plan day list, the
      shopping aisle list, and the settings sections. Done when every tab
      switch and every push/pop animates in the right direction and
      `npm test` passes unchanged.
- [x] **P4-04** Playwright: a tab switch ends on the destination screen with
      every item at full opacity and no residual transform, and the
      reduced-motion run commits with no travel.

## P5 — Fixes from use

Found while using the deployed app, not planned work. `PLAN.md` is the spec
for each; where it is silent the change says so in its commit message.

- [x] **P5-01** Name the three ways a Netlify function refuses a caller
      (`no_session`, `no_household`, `misconfigured`) instead of one
      `unauthorized`, log the refusal, refuse a `SUPABASE_SERVICE_ROLE_KEY`
      that is not a service-role key, retry once through a session refresh
      before giving up, and sign out locally rather than globally. Done when
      `netlify/tests/auth.test.ts` and `src/features/recipes/importApi.test.ts`
      pass and an import failure names its own cause.
- [x] **P5-02** Reach the list for any week: `activeListWeekStart` sends the
      Shop tab to next week when only next week has a list, the plan's top bar
      opens the list for the week on screen, and the shopping screen gets the
      plan's week chevrons. Done when `weeks.test.ts`, `PlanPage.test.tsx` and
      `ShoppingPage.test.tsx` cover all three.
- [x] **P5-03** Shopping screen spacing: one 20 px column for the header,
      store tabs, quick-add and aisle stack, as the Shop mockup has it, instead
      of margins on some children and none on others; and one empty state for
      an empty week, not two. Done when the screen matches
      `docs/design/mockups/Shop.dc.html` at 390 px and `ShoppingPage.test.tsx`
      passes.
- [x] **P5-04** Slower page transitions (rise 500 ms, departure 250 ms with a
      24 ms stagger), the outgoing screen keeps its first commit deadline
      across a second navigation, and marked items drop `will-change`. Done
      when `PageTransition.test.tsx` covers the held deadline and
      `e2e/motion.spec.ts` passes, including a fast double tab switch.
- [x] **P5-05** Settings: the ingredient catalog opens from its own button
      instead of standing open, so the sections below it are reachable, and is
      not fetched until it is opened. Open, its row counts the ingredients and
      staples it holds. Done when `CatalogSection.test.tsx` passes.
- [x] **P5-06** A dropped realtime channel stopped being silent. `subscribe()`
      was called without its status callback, so a websocket that died while
      `navigator.onLine` stayed true left the shopping list looking synced
      while the other phone ticked items off; nothing refetched until the app
      was backgrounded or the network came back. Every rejoin now refetches,
      and the items query polls while the channel is down. Done when
      `shopApi.test.tsx` covers a rejoin refetching, each failure status
      reporting the sync as down, and a rejoin mid-tap not overwriting the
      optimistic value.
- [x] **P5-07** The day row's "+" gets its own screen (spec 4.5a) at
      `/plan/:weekStart/add/:day`, outside `AppShell` so the nav pill goes, the
      way `/recipes/:id/cook` already is. "Add to Mon 21" from `dayLabel`, an X
      back to the plan, the library's search and filter with their state in the
      URL, and a tap on a card adds the recipe with an "Added to Mon 21" toast
      carrying Undo. An icon on the card opens the recipe instead, carrying the
      day so its own button finishes. A day's add closes the screen; an
      Unscheduled add leaves it open. The old `?pick=` mode of `LibraryPage`
      goes, along with the picker heading and card link it needed. Done when
      `AddRecipePage.test.tsx` covers add-on-tap, Undo, the icon route, the two
      close behaviours and a filtered search, `PlanPage.test.tsx` still passes,
      and `e2e/recipes.spec.ts` adds a recipe to a day in three taps.
- [x] **P5-08** The primary action moves out from under the fold (spec 4.3).
      `RecipeForm` grows a bar stuck to the top of the form holding the primary
      action, so an import that needs no edits saves in one tap: one action
      lives there only, several keep the primary on top and the full row at the
      bottom. Recipe detail's "Add to this week" does the same when it was
      reached from the add screen. Top-anchored, not bottom, because the pill
      nav owns the bottom (spec 12). Done when `RecipeForm.test.tsx` covers the
      one-action and multi-action layouts, `ImportRecipePage.test.tsx` saves
      without scrolling, `EditRecipePage.test.tsx` still picks the right action
      per button, and the bar clears 48 px with a keyboard open at 390 px.
- [x] **P5-09** A failed save names its reason and marks the field (spec 4.3).
      `Field` takes an error message and sets `aria-invalid`, which already
      draws the `danger` ring, and `IngredientPreview` marks the offending row.
      Submit validates first, stops, and scrolls the first bad field into view.
      Quantity and unit are explicitly **not** required: both columns are
      nullable and "Salt" is a real line. Server errors stop collapsing into
      "Could not save the recipe. Try again." — the RPC's SQLSTATEs each get a
      sentence, the way `STALE_SAVE` already does, and an unmapped error shows
      its own message. Done when a test covers a blocked submit marking the
      right field, a quantity-less row saving, and each mapped SQLSTATE
      producing its own message. Needs the failing input first: nothing in the
      schema or the RPC requires a quantity, so the reported trigger is not the
      cause and reproducing it is part of the task.
- [x] **P5-10** An import keeps the recipe card's notes (spec 4.4). Notes are
      not in schema.org, so no tier can find them: a new pure
      `extract/wprm.ts` reads `div.wprm-recipe-notes` inside the card's own
      container with cheerio, `ExtractedRecipe` grows `notes`, and
      `ImportRecipePage` passes it to the form, whose textarea and whose
      `recipe_versions.notes` column already exist. Scoped to the container so
      a roundup cannot attach one card's notes to another's recipe, and to one
      card per page for now. Card ingredients are explicitly **not** scraped —
      both WPRM fixtures carry the same lines in JSON-LD, in a cleaner form
      `parse.ts` already handles. Done when `wprm.test.ts` covers nested
      markup, no card, and several cards, the two WPRM fixtures produce notes
      while the other eight produce `null`, and `ImportRecipePage.test.tsx`
      prefills and saves them.

## P6 — Session durability

Nobody has reported being signed out yet; this phase exists because the
current code turns any failed token refresh into a sign-in wall, which
would land at the worst moment (mid-shop, bad signal). Spec §5 promises
"you are not logging in in the store" and that promise is not currently
kept under a network failure.

Three different causes present identically as "signed out", so P6-01
comes first and decides how much of the rest is needed:

1. The Supabase project paused (free tier, 7 days idle) — refresh calls
   fail against a sleeping project. **P0-11 is the fix and is still
   open**; ship it before concluding anything from P6-01's data.
2. A transient refresh failure treated as a sign-out by our own code.
3. iOS evicting the installed app's storage. Real but rarest: a
   home-screen app has its own container and is not subject to the
   7-day script-writable cap that applies to Safari browsing.

- [x] **P6-00 (owner)** Confirm the Supabase auth settings are not
      expiring sessions on their own: no inactivity timeout, no session
      time-box, and note the refresh-token rotation and reuse-interval
      values. Rotation plus a webview iOS froze mid-refresh is the
      classic way to consume a refresh token and never receive the
      replacement. Record the values and change nothing yet: the defaults
      are fine, P6-02 and P6-03 attack that race directly, and P6-01 will
      say whether it is happening. Done when the four values are written
      into this task.

      **Read in the Supabase dashboard on 2026-09-21, unchanged since:**

      | Setting                      | Value    |
      | ---------------------------- | -------- |
      | Inactivity timeout           | none     |
      | Session time-box             | none     |
      | Refresh-token rotation       | on       |
      | Refresh-token reuse interval | 10 s     |

      Nothing is expiring sessions on its own, so neither of the first two
      explains a sign-out. The last two are Supabase's defaults and are the
      pairing this task exists to find: with rotation on, an iOS webview
      frozen mid-refresh can consume a refresh token and never receive the
      replacement, and a 10 s reuse interval is a narrow window in which to
      retry. That makes P6-02 (a failed refresh is not a sign-out) and P6-03
      (refresh on resume) load-bearing rather than precautionary. Changed
      nothing, as the task says; raising the reuse interval stays available
      if P6-01's reports show the race actually happening.
- [x] **P6-01** Report unexpected sign-outs. `onAuthStateChange`
      (`src/features/auth/AuthProvider.tsx`) ignores the event name
      today; use it, and distinguish a `SIGNED_OUT` that followed our own
      `signOut()` from one that did not. Report the latter through
      `reportError` with `navigator.onLine` and whether a token was still
      in storage. Done when a hand-forced refresh failure produces one
      report and a real sign-out produces none.
- [x] **P6-02** Stop conflating "refresh failed" with "signed out" — worth
      doing whatever P6-01 says, because it is a bug on its own. Cold
      start renders from the stored session rather than blocking on a
      refresh that can fail (`AuthProvider`'s `getSession` `.catch`
      currently resolves to signed-out); `AuthGate` holds the last-known
      session and shows a reconnecting state, or the app with the existing
      `OfflineBanner`, when the session drops while offline. Only a real
      auth rejection or a deliberate sign-out reaches `SignInPage`. Done
      when a Vitest covers both paths and the shopping screen survives
      going offline with an expired access token.
- [x] **P6-03** Refresh on resume. iOS freezes the webview when the app is
      backgrounded, so supabase-js's auto-refresh timer does not fire;
      reopening after a day races the first query against a long-expired
      token. Kick the refresh from a `visibilitychange` handler. Done when
      a backgrounded-overnight relaunch issues no failed request.
- [x] **P6-04** Call `navigator.storage.persist()` once on load and log
      the answer. One line, degrades to nothing where unsupported. Done
      when the granted/denied result appears in the log on an installed
      iPhone.
- [x] **P6-05** Return to the attempted route after re-auth. A sign-out
      mid-shop currently lands back at `/` after signing in. Capture the
      location in `AuthGate` and restore it. Done when signing in from a
      deep link ends on that screen, covered by a Vitest.

## P7 — Admin portal

`PLAN.md` section 14 is the spec. Independent of the session-durability
phase; either can go first.
Every task here replaces something currently done in the Supabase dashboard
or by a hand-written migration.

- [x] **P7-01** Migration: `platform_admins` (`user_id` primary key,
      `created_at`), seeded with the owner's id, select-own RLS so a client
      can tell whether to show the entrance; and `admin_audit_log` (actor,
      action, target household, target user, `jsonb` detail, timestamp),
      append-only, readable by admins only. Plus an `is_platform_admin()`
      helper every later RPC calls. Done when a `supabase test db` test shows
      an authenticated non-admin can neither read `platform_admins` rows
      other than its own nor write either table.
- [x] **P7-02** RPCs for the account queue: `admin_list_pending()`,
      `admin_approve_account(user_id)`, `admin_revoke_account(user_id)`,
      `admin_reject_account(user_id)` (deletes the approval row and the
      `auth.users` record). All `security definer`, revoked from `public` and
      `anon`, each raising `42501` for a caller not in `platform_admins`, each
      writing `admin_audit_log` in the same transaction. Done when a DB test
      covers refusal for a non-admin on all four and approval flipping
      `approved_at`.
- [x] **P7-03** RPCs for membership: `admin_add_member(user_id, household_id,
      role)`, `admin_create_household_for(user_id, name)` (reusing
      `seed_household` so the result matches `create_household`),
      `admin_set_role(user_id, household_id, role)`,
      `admin_remove_member(user_id, household_id)` which leaves household data
      alone. Done when a DB test proves an admin-created household has the
      same default store and catalog as a self-created one, and that removing
      a member deletes no recipes.
- [x] **P7-04** RPCs for copying recipes: `admin_copy_recipe(recipe_id,
      target_household_id)` writing the recipe, its original version and its
      ingredients into the target the way `save_recipe_version` does, and
      `admin_promote_recipe(recipe_id)` / `admin_demote_recipe(recipe_id)`
      moving a **copy** to and from `household_id` null so it joins the
      curated set of migration 0019. Refuses a variant of a locked original.
      Done when a DB test shows the copy is editable in the target, the source
      is byte-identical afterwards, a promoted recipe is readable by an
      unrelated household through the existing "Basketful" filter, and the
      source household keeps its own copy.
- [x] **P7-05** `/admin` screen and the Settings row that reveals it, both
      gated on `platform_admins` in the client and enforced by the RPCs: the
      pending queue with approve / revoke / reject, household membership with
      the P7-03 actions, a recipe picker with copy and promote, and the audit
      log. Section 12's tokens, 48 px targets, no emoji, Lucide icons. Done
      when `AdminPage.test.tsx` covers the queue and one action of each kind,
      and a non-admin visiting `/admin` directly sees the not-found redirect.
- [x] **P7-06** System state panel on `/admin`: counts of households, members,
      recipes and imports this week, and when the keep-alive last ran (P0-11),
      via a one-row `system_heartbeat` table the keep-alive writes. The newest
      failed import and the P6-01 sign-out reports moved to spec 14's later
      ideas: neither is recorded anywhere SQL can read, so both cost a new
      table written on every event. Done when the panel renders from one RPC
      with a test, and reads nothing a non-admin could read.
- [ ] **P7-07 (deferred)** Notify the owner when an account goes pending, so
      the queue is not something to remember to check. **Put off deliberately**:
      once `/admin` exists the queue is a screen already being opened, and a
      queue with two accounts in it is not one that gets forgotten. Pick it up
      when a sign-up is actually missed. The spec is written and the channel
      decided (email via Resend, `RESEND_API_KEY` + `OWNER_NOTIFY_EMAIL`), so
      it is an afternoon when that day comes. Done when a new sign-up produces
      one notification and an already-approved sign-in produces none.

## P8 — Public home page

`PLAN.md` section 15 is the spec. Independent of every other phase, except
that its "request access" copy describes the queue P7-02 drains.

- [x] **P8-01** Move the PWA entry point before the route exists, so no
      install ever lands on the marketing page: `manifest.webmanifest`
      `start_url` becomes `/recipes`, `id` stays `/`, `scope` stays `/`. Done
      when the installed iPhone app still opens on the library after the
      change, verified on the real device per P0-10a.
      Device result (deploy preview of `p8-01`): a fresh install opened on the
      library, and deep routes stay in the app (no Safari view). Still to record
      after the production deploy: whether an already-installed app kept the old
      `start_url` or needed a reinstall (a preview is a different origin, so it
      cannot answer this).
- [x] **P8-02** `supabase/seed.sql` seeds the demo household "The Sample
      Kitchen" — a week of `plan_days` and `plan_recipes` drawn from the
      curated recipes, a generated list, and one dedicated local dev member for
      the capture script to sign in as. **Local stack only, not a migration**
      (spec 15, amended): the hosted project never reads a demo row, so zero
      demo rows in production beats zero-readable ones. Do not extend
      `dev_join_seed_household` — `useHousehold()` does `.limit(1)
      .maybeSingle()`, so a user in two households resolves to either. Done
      when a DB test proves the other seeded household and `anon` can read none
      of its rows, the demo member belongs to exactly one household, and
      `npm run test:e2e` still passes.
- [x] **P8-03** Playwright capture script writing `public/screenshots/` from
      the demo household at phone width: library, import preview, plan, list,
      shopping mode. Run on demand, not in CI. Done when `npm run shots`
      regenerates all five against the local stack.
- [x] **P8-04** The page itself at `/`, outside `AuthGate`, with the four
      content blocks of section 15 and "request access" as the call to action;
      signed-in visitors redirect to `/recipes`; screenshots lazy-loaded;
      network-first so a redesign is not stuck behind the cached shell. Done
      when `HomePage.test.tsx` covers the signed-out and signed-in cases, the
      page passes an axe check, and it reads correctly at 390 px and at
      desktop width in both themes.

## P9 — One calendar for the household

- [ ] **P9-01** Move `week_start_dow` from `user_settings` to `households`
      (spec `docs/specs/P9-01-household-week-start.md`, migration 0030).
      Today the setting is per user and the plan is per household, so two
      members can compute different grids over one plan, and migration 0029
      means whoever changes theirs moves the shared plans under the other.
      Backfill from the earliest-joined member, repoint
      `set_week_start_dow` at the household row, drop the old column, and
      move nothing on deploy. Done when both members read one value, a
      non-member is refused `42501`, and `supabase test db` passes.

## REL — Version and release notes

Spec `docs/specs/REL-01-05-release-notes.md`. Phase 8 is 1.0.0.

- [x] **REL-01** `package.json` goes to `1.0.0`, `VITE_APP_VERSION` comes
      from it, `src/features/releases/notes.ts` holds the notes, and
      `src/lib/releases.ts` decides what is unseen. Done when
      `releases.test.ts` and `notes.test.ts` pass, including the check that
      the newest released entry matches `package.json`.
- [x] **REL-02** Migration 0031: `user_settings.last_seen_version`. Done when
      `supabase test db` passes `0031_last_seen_version.test.sql` and
      `database.ts` is regenerated.
- [x] **REL-03** The "What's new" sheet after sign-in and the Settings row
      with the version. Done when `WhatsNewGate.test.tsx` covers the unseen,
      new-user, stale-device and failed-write cases and
      `WhatsNewSection.test.tsx` opens the history.
- [x] **REL-04** The "update ready" banner from `/version.json`, which
      `sw.js` never caches. Done when `useUpdateAvailable.test.ts` covers a new
      build, the same build, `dev`, and a failed fetch, and
      `serviceWorker.test.ts` covers the exclusion.
- [x] **REL-05** `CLAUDE.md` rule for writing notes, and 1.0.0's notes. Done
      when the rule is in `CLAUDE.md` and the notes list what a user would
      notice from phases 5-8.

## Later (do not build)

Bookmarklet import, breakfast / lunch / dinner slots on a day row (today a
day holds one meal, dinner), photo-to-text, nutrition, per-user variant UI,
a third store, Costco default seed list, a shared or community recipe
library across households, and any monetization (affiliate links, premium
tier, ads; spec §13).

Native iOS is a `PLAN.md` §40 non-goal and the installed PWA covers it.
`docs/native-ios.md` is the decision record: what a Capacitor wrap would
cost, and the one signal (the share sheet) that should make us revisit.
