# Grocery List & Recipe App — Build Plan

A private, two-person web app: keep a library of recipes (typed in by hand or
imported from a URL), pick recipes for the week, and get a combined, aisle-sorted
grocery list you can check off on your phone in the store. Zero hosting cost.

---

## 1. Goals and non-goals

**Goals**

- Recipe library with two ways in: manual entry, or paste a URL and import.
- Build a weekly plan from recipes plus ad-hoc items ("milk", "bananas").
- Generate one merged grocery list: duplicates combined, grouped by aisle,
  servings scaled, pantry staples excluded.
- Shopping mode on a phone: big checkboxes, live sync between both of you.
- Free hosting, no credit card required.

**Non-goals for v1** (revisit later if wanted)

- Nutrition, calories, macros.
- Multi-store support (Costco vs. regular store).
- Sharing with people outside the household.
- Native mobile apps. A PWA installed to the home screen covers this.

---

## 2. Recommended stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite + React + TypeScript + Tailwind | Simple SPA, fast, mobile-first is easy. No SSR needed. |
| Data + auth + realtime | Supabase (free tier) | Postgres, Google/magic-link auth, row-level security, realtime subscriptions, all in one. |
| Static hosting | Netlify (free tier) | Free HTTPS, deploy on push from GitHub, PR preview builds. |
| Recipe URL fetcher | Netlify Function (TypeScript) | Browsers can't fetch other sites (CORS), so one small server function does it. 125k free calls/month. |
| Data fetching / cache | TanStack Query | Optimistic updates for check-offs, easy retry. |
| Ingredient parsing | `parse-ingredient` npm package | Handles "1 ½ cups", "2-3 cloves", "1 (14 oz) can" better than hand-rolled regex. |
| HTML parsing (server) | `cheerio` | Pull `<script type="application/ld+json">` and fall back to microdata. |

Alternatives considered: Firebase (Cloud Functions need a paid plan with a card
on file), Cloudflare Pages + D1 (fine, but Supabase's auth + realtime save the
most work), Next.js (unnecessary here; one function is all the backend we need).

**Free-tier limits that matter**

- Supabase: 500 MB database, 50k monthly active users, 2 projects. Plenty.
- **Supabase pauses a free project after 7 days with no API activity.** A
  skipped week of meal planning would pause it and someone has to un-pause it in
  the dashboard. Mitigation: a GitHub Actions cron job that hits the REST
  endpoint every 3 days. Cheap insurance, set up in phase 0.
- Netlify: 100 GB bandwidth, 300 build minutes/month. Two users won't dent it.
- No automated backups on Supabase free. Add an "Export all recipes as JSON"
  button and run it occasionally. Also protects against lock-in.

---

## 3. Data model

```
households            id, name, created_at
household_members     household_id, user_id (auth.users), role
                      -> every table below is scoped by household_id via RLS

recipes               id, household_id, title, source_url (nullable, unique per
                      household), image_url, servings, prep_minutes,
                      cook_minutes, instructions (text[]), notes, tags (text[]),
                      is_archived, created_by, created_at, updated_at

recipe_ingredients    id, recipe_id, position, section ("For the sauce"),
                      raw_text (exactly as written / imported),
                      quantity (numeric, nullable), quantity_max (for ranges),
                      unit (nullable), name (normalized), prep_note ("diced"),
                      is_optional

ingredient_catalog    household_id, canonical_name, aliases (text[]),
                      category (aisle), is_staple
                      -> learned mappings: once you tell it "scallion" =
                         "green onion" and lives in Produce, it remembers

plans                 id, household_id, week_start (date), status
                      (planning | shopping | done), notes

plan_recipes          plan_id, recipe_id, servings_multiplier,
                      day (nullable), meal (nullable)

plan_items            id, plan_id, name, quantity, unit, category,
                      is_checked, is_skipped ("already have it"),
                      is_manual, source_recipe_ids (uuid[]),
                      source_texts (text[]), position, updated_at
                      -> this IS the grocery list. It's a snapshot, so past
                         lists survive later recipe edits and deletions.
```

Row-level security: a user can read/write rows whose `household_id` matches a
row in `household_members` for `auth.uid()`. Nobody outside the household sees
anything, and unknown sign-ups see an empty app with no household. Only the
anon key ships to the browser. The service-role key lives only in the Netlify
function's environment.

---

## 4. Core features

### 4.1 Recipe library

- List view with search (title, tag, ingredient), sort by name / recently added
  / last cooked, favorite toggle, tag filter.
- Recipe detail: image, servings, times, ingredients (grouped by section),
  instructions, source link, notes ("we like extra garlic").
- Manual entry form. Ingredients entered one per line as free text; the parser
  splits them into quantity / unit / name and shows the result so you can fix it.
- Edit, duplicate, archive (soft delete). Archived recipes stay attached to
  historical plans.
- "Last made" and "times made" derived from plan history.

### 4.2 URL import

Server function `POST /api/import-recipe { url }`, auth-required (verifies the
Supabase JWT so it isn't an open proxy).

Extraction order, first hit wins:

1. **JSON-LD** `@type: Recipe`. This covers the large majority of recipe sites
   because Google requires it for rich results. Must handle: `@graph` arrays,
   `@type` given as an array, multiple JSON-LD blocks, `recipeInstructions` as a
   string / string array / `HowToStep[]` / `HowToSection[]`, `recipeYield` as a
   string or number or array, HTML entities and `<br>` inside strings.
2. **Microdata / RDFa** (`itemtype="https://schema.org/Recipe"`). Older sites.
3. **Heuristic fallback**: find a heading matching /ingredients/i and grab the
   following `<ul>`/`<ol>`; same for instructions. Flag result as "low
   confidence".
4. **Nothing found**: return the page title and let the user paste text into
   the manual form. Never fail silently.

Always show an editable preview before saving. Dedupe on `source_url`
(normalized: strip tracking params, trailing slash, `www`): if it already
exists, offer "open existing" or "re-import and overwrite".

Server-side safety: only `http(s)`, resolve DNS and refuse private / loopback
ranges (SSRF), 10 s timeout, 2 MB response cap, follow at most 5 redirects, send
a normal browser User-Agent.

### 4.3 Weekly plan

- One plan per week, keyed on `week_start`. "This week" and "next week" are one
  tap away. Configurable week start day (default Sunday).
- Add recipes from the library with a servings multiplier (recipe says 4, you
  want 6 → 1.5x). Optionally assign to a day, but a plain bag of recipes is
  fine and is the default.
- Add ad-hoc items directly ("dish soap", "bananas").
- "Copy last week" to start from a previous plan.

### 4.4 Generate the list

For each plan recipe, for each non-optional ingredient:

1. Scale quantity by the multiplier.
2. Normalize the name: lowercase, singularize, strip prep notes, apply
   `ingredient_catalog` aliases.
3. Drop it if the catalog marks it as a staple (salt, pepper, olive oil) unless
   the recipe calls for a large amount (configurable threshold, e.g. ≥ 1 cup).
4. Merge with existing items of the same normalized name **and compatible
   unit**. `2 cups flour` + `1 cup flour` → `3 cups flour`. `1 cup flour` +
   `200 g flour` → one line, two sub-quantities shown ("1 cup + 200 g"). Don't
   guess conversions between volume and weight.
5. Assign an aisle category from the catalog; unknown → "Other", and any
   category you set is written back to the catalog so it's learned.
6. Keep `source_recipe_ids` so the list can show "for: Chili, Tacos".

Regeneration rules (important, easy to get wrong): regenerating after adding a
recipe must **not** wipe manual items or checked state. Recipe-sourced items are
re-derived and matched to existing rows by normalized name; manual items and
`is_checked` / `is_skipped` flags are preserved; items whose source recipe was
removed are deleted.

### 4.5 Shopping mode

- Grouped by aisle, aisle order configurable (match your store's layout).
- Big tap targets, checked items drop to the bottom of their group and fade.
- "Skip" = already have it at home (distinct from bought).
- Quick-add box at the top for things you remember in the store.
- Realtime: both phones subscribe to `plan_items` for the active plan, so one
  person's check-off appears on the other's screen within a second.
- Optimistic updates with retry so a dead spot in the store doesn't lose a tap.
- Tap an item to see the raw ingredient lines it came from.
- "Finish shopping" marks the plan done; unchecked items can roll into next week.

### 4.6 PWA

- `manifest.json` + icons so it installs to the home screen and opens full
  screen. Service worker caches the app shell only; data still comes from
  Supabase. True offline editing is out of scope for v1.

---

## 5. Edge cases and things not in the original ask

**Import**

- Sites with no structured data, paywalls (NYT Cooking), heavy JS rendering, or
  bot-blocking (403 from Cloudflare). Fallback is always "paste it in".
- Video-only recipes (TikTok, Instagram, YouTube). Not importable; store the
  URL + manual ingredients.
- Pages containing several recipes (roundups). Take the first `Recipe` node and
  say so in the preview.
- Ingredient text quirks: unicode fractions (½), ranges ("2-3 cloves"), "to
  taste", "juice of 1 lemon", "1 (14 oz) can", "salt and pepper", sub-headers
  inside the list ("For the sauce:"), metric vs. US units, non-English pages.
- Image URLs go stale. Store the URL only; show a placeholder if it 404s.
  Copying images into Supabase storage is a later nice-to-have.
- Long-term: a bookmarklet / Android share-target that grabs the JSON-LD from
  the page in your own browser and posts it to the app. Sidesteps bot-blocking
  entirely.

**Aggregation**

- Same thing, different names: scallion / green onion, cilantro / coriander,
  eggs / egg. Handled by the catalog aliases, which grow as you correct them.
- Fractional discrete items after scaling (1.33 eggs). Round up for countable
  units; display as mixed fractions for cups/tbsp.
- Recipe quantity vs. purchase quantity: the list says "tomato paste (3 tbsp)",
  not "0.5 can". The number is a hint for how much to buy, not a purchase count.
- Optional ingredients are excluded by default with a toggle to include.
- Sub-recipes (a pizza recipe that links to your dough recipe). Out of scope
  for v1; note it as a possible `recipe_components` table later.

**Data integrity**

- Editing a recipe after generating the list doesn't change the list; a
  "regenerate" button does, following the rules in 4.4.
- Deleting a recipe used in past plans: archive, don't hard-delete. The plan's
  snapshot keeps the history readable anyway.
- Both of you editing the same list at once: last write wins per item, which is
  fine for checkboxes. Realtime keeps screens in sync.

**Auth and access**

- Google sign-in is the smoothest on phones. Magic links work but mean opening
  email every time the session expires. Disable public sign-up in Supabase, or
  rely on RLS so an unknown account just sees nothing.
- Long session lifetime so you aren't logging in in the store.

**Ops**

- Supabase auto-pause (see section 2). Keep-alive cron in GitHub Actions.
- Environment secrets: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in
  Netlify build env; `SUPABASE_SERVICE_ROLE_KEY` only in the function's env.
- Export/import JSON for backups and to avoid lock-in.

---

## 6. Phases

**Phase 0 — Foundations (1 evening)**

- Scaffold Vite + React + TS + Tailwind; Netlify config; deploy the empty shell.
- Create Supabase project; write the schema + RLS as SQL migrations in
  `supabase/migrations/`; create the household and add both users.
- Google auth working end to end. Keep-alive GitHub Action.

**Phase 1 — Recipes**

- Recipe list, detail, manual create/edit, archive, tags, search.
- Ingredient parser with editable preview.
- Import function: JSON-LD + microdata + heuristic fallback + dedupe.

**Phase 2 — Plan and list**

- Weekly plan screen, add/remove recipes, servings multiplier, ad-hoc items.
- List generation with merging, staples, catalog aliases, categories.
- Shopping mode with realtime sync and optimistic check-offs.

**Phase 3 — Polish**

- PWA manifest + service worker, aisle ordering, "copy last week", roll over
  unchecked items, JSON export, last-cooked stats, staples management UI.

**Later ideas**

- Bookmarklet / share-target import. Multi-store lists. Day-by-day meal
  calendar view. Photo of a handwritten recipe → text. Nutrition.

---

## 7. Proposed repo layout

```
/
  src/                 React app
    features/recipes, plans, shopping, auth
    lib/supabase.ts, lib/ingredients.ts (parse + normalize + merge)
  netlify/functions/import-recipe.ts
  supabase/migrations/*.sql
  .github/workflows/keepalive.yml
  netlify.toml
  PLAN.md
```

`lib/ingredients.ts` (parse, normalize, merge) gets real unit tests. It's the
part most likely to produce a wrong list, and it's pure logic.

---

## 8. Assumptions and open questions

Assumptions made in this plan:

- US units by default, metric shown as-is when a recipe uses it.
- Week starts Sunday.
- A week is a bag of recipes; assigning recipes to specific days is optional.
- Google sign-in for both accounts.

Questions worth answering before phase 2, none of which block phase 0 or 1:

1. Do you want a day-by-day calendar view, or is "these 5 recipes this week"
   enough?
2. One store, or do you split between two (e.g. Costco + a regular store)?
3. Which day does your week start?
