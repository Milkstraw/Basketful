# Grocery List & Recipe App — Plan and Spec

A private, two-person web app: keep a library of recipes (typed in by hand or
imported from a URL), pick recipes for the week, and get a combined, aisle-sorted
grocery list you can check off on your phone in the store. Zero hosting cost.

This document is the spec the builder works from. Where it says MUST, that is a
requirement with a test behind it (section 10). Where it says SHOULD, do it
unless it costs more than an hour. Where it says LATER, do not build it.

---

## 1. Goals and non-goals

**Goals**

- Recipe library with two ways in: manual entry, or paste a URL and import.
- Library is searchable, filterable (cuisine, dish type, protein, diet,
  ingredient), and sortable. Tags are detected automatically and editable.
- Every recipe keeps an immutable original plus an editable "our version".
  Anyone in the household can switch between them. The model must extend to
  per-user versions when the app opens to the public.
- Plan the week on a calendar: choose which days get a meal, put recipes on
  days, reorder them. Plus ad-hoc items ("milk", "bananas").
- Generate one merged grocery list split across two stores (Winco and
  Costco): duplicates combined, grouped by aisle per store, servings scaled,
  staples and optional ingredients included but marked.
- Shopping mode on a phone: big checkboxes, live sync between both of you.
- Free hosting, no credit card required.

**Non-goals for v1**

- Nutrition, calories, macros.
- More than one meal per day. The calendar plans dinner and a day row holds
  one recipe; a breakfast or lunch recipe goes on a day of its own or waits
  in Unscheduled. Separate breakfast / lunch / dinner slots are a later idea
  (`docs/TASKS.md`).
- Sharing with people outside the household. (The data model is ready for it;
  the UI is not.)
- Native mobile apps. A PWA installed to the home screen covers this.
- Version history beyond original + variant. No undo stack, no diffs of diffs.

---

## 2. Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vite + React 19 + TypeScript + Tailwind v4 | Simple SPA, mobile-first. No SSR needed. React 19 because current shadcn/ui components pass `ref` as a prop. |
| Routing | React Router 7, declarative mode (`react-router`) | Filter state lives in the URL. Same API as v6. |
| Data + auth + realtime | Supabase (free tier) | Postgres, Google auth, row-level security, realtime, one vendor. |
| Static hosting | Netlify (free tier) | Free HTTPS, deploy on push, PR previews. |
| Recipe URL fetcher | Netlify Function (TypeScript) | Browsers can't fetch other sites (CORS). 125k free calls/month. |
| Data fetching | TanStack Query v5 | Optimistic updates, retry, cache. |
| Ingredient parsing | `parse-ingredient` (npm) | Handles "1 ½ cups", "2-3 cloves", "1 (14 oz) can". |
| HTML parsing (server) | `cheerio` | Read `<script type="application/ld+json">`, microdata. |
| Tests | Vitest + React Testing Library; Playwright for 3 smoke flows | Pure logic gets unit tests; UI gets a few end-to-end checks. |
| UI (section 12) | shadcn/ui (Radix), `lucide-react`, `@fontsource/outfit`, `@dnd-kit/*` | Named in section 12; listed here so this table is the one dependency list. |
| Errors | `@sentry/react`, `@sentry/node` (optional) | Phase 0 error reporting. |
| Push notifications (server) | `web-push` | #71. Signs the VAPID JWT and does the RFC 8291 payload encryption; imported only by `notify-list-additions`, never the browser. |
| Local database | `supabase` CLI as a dev dependency | Migrations, local Postgres for DB tests, type generation. |

Alternatives rejected: Firebase (Cloud Functions need a card on file),
Cloudflare Pages + D1 (fine, but Supabase auth + realtime saves the most work),
Next.js (one function is the whole backend; SSR buys nothing here).

**Free-tier limits that matter**

- Supabase: 500 MB database, 1 GB file storage, 2 GB storage egress per
  month, 50k monthly active users. Plenty: at ~150 KB per resized recipe
  photo, 1 GB is several thousand recipes.
- **Supabase pauses a free project after 7 days without API activity.** A
  skipped week of meal planning pauses it and someone has to un-pause it in the
  dashboard. Mitigation: a Netlify **scheduled function** (free tier) that
  runs a trivial select through the REST endpoint every 3 days. Not a
  GitHub Actions cron: GitHub disables scheduled workflows in a repository
  after 60 days without commits, which is exactly what happens once the app
  is built, so that approach fails silently at the moment it matters. Set
  up in phase 0.
- Netlify: 100 GB bandwidth, 300 build minutes/month. Two users won't dent it.
- No automated backups on Supabase free. Add "Export everything as JSON" and
  run it occasionally. Also avoids lock-in.

---

## 3. Data model

All tables have `id uuid primary key default gen_random_uuid()`, `created_at`,
`updated_at` (trigger-maintained) unless noted. Every household-owned table has
`household_id` and an RLS policy: the row is visible and writable only if
`auth.uid()` is in `household_members` for that `household_id`. Additional
restrictions are called out per table.

```
households            name, default_servings (numeric, default 4; unused
                      since #77, kept so no migration was needed)
household_members     household_id, user_id (auth.users), role ('owner'|'member')
user_settings         user_id PK, week_start_dow (0-6, default 0),
                      unit_system ('us'|'metric', default 'us'),
                      edit_scope ('household'|'user', default 'household')

-- Stores (4.8). Seed: Winco (position 0, default), Costco (position 1).
stores                household_id, name, position, aisle_order (text[]),
                      is_default (bool; exactly one per household)

-- Recipe container: identity and shared metadata. Content lives in versions.
recipes               household_id, source_url (nullable; as entered),
                      source_url_normalized (nullable; computed by
                        `lib/urls.ts` before insert; UNIQUE (household_id,
                        source_url_normalized)), source_domain,
                      image_path (nullable; Supabase Storage object path),
                      image_source_url (nullable; where it was copied from),
                      import_snapshot (jsonb, nullable; the extracted
                        structured data as received, for re-parsing later),
                      imported_at (nullable),
                      is_favorite, is_archived, rating ('up'|'down'|null),
                      created_by, cooked_count (int),
                      last_cooked_at (nullable), search_text (tsvector,
                      generated; see 4.1)

-- Storage: private bucket `recipe-images`, objects at
-- <household_id>/<recipe_id>.<ext>. RLS on storage.objects: a user may read
-- and write objects whose first path segment is a household they belong to.

-- Recipe content. Exactly one 'original' per recipe, 0..n variants.
recipe_versions       recipe_id, kind ('original'|'variant'),
                      scope ('household'|'user'),      -- who owns a variant
                      scope_user_id (nullable; set when scope='user'),
                      title, servings (numeric), prep_minutes, cook_minutes,
                      instructions (jsonb: [{section?, text}]),
                      notes, created_by, based_on_version_id (nullable),
                      is_locked (bool)                  -- see 4.6
                      UNIQUE (recipe_id) WHERE kind='original'
                      UNIQUE (recipe_id, scope, scope_user_id)
                        NULLS NOT DISTINCT WHERE kind='variant'
                      -- NULLS NOT DISTINCT is required: the household
                      -- variant has a null scope_user_id, and a plain
                      -- unique index treats nulls as distinct, which would
                      -- allow two "our version" rows for one recipe.

recipe_ingredients    version_id, position, section (nullable),
                      raw_text, quantity (numeric, nullable),
                      quantity_max (nullable, for ranges), unit (nullable),
                      name (normalized), prep_note (nullable), is_optional

-- Which version each user is looking at. Absent row = default rule (4.6).
recipe_view_prefs     user_id, recipe_id, version_id   PK (user_id, recipe_id)

-- Tag vocabulary and assignments (4.2)
tags                  household_id (nullable = global seed), family
                      ('cuisine'|'dish_type'|'protein'|'diet'|'other'),
                      slug, label, synonyms (text[])
recipe_tags           recipe_id, tag_id, source ('auto'|'user'),
                      is_suppressed (bool)   PK (recipe_id, tag_id)

-- Ingredient knowledge: aliases, aisle, staples (4.4)
ingredient_catalog    household_id, canonical_name, aliases (text[]),
                      category (aisle), is_staple,
                      is_liquid (bool default false; a bare oz means fl oz,
                        see 4.7),
                      store_id (nullable → household default store),
                      purchase_unit (nullable, e.g. 'quart'),   -- see 4.7
                      purchase_size (numeric, nullable)         -- e.g. 1

-- Weekly plans
plans                 household_id, week_start (date), status
                      ('planning'|'shopping'|'done'), notes,
                      generated_at (nullable), cooked_at (nullable, #133)
                      UNIQUE (household_id, week_start)
plan_days             plan_id, day (0-6), has_meal (bool default true),
                      note (nullable: "leftovers", "eating out")
                      PK (plan_id, day); seven rows created with the plan
plan_recipes          plan_id, recipe_id, version_id, servings_multiplier
                      (numeric default 1), day (nullable 0-6; null =
                      unscheduled), position (int; order within the day or
                      within the unscheduled bucket), ingredients_bought
                      (bool default false; carried over with its food
                      already bought, left off the list, #133)
plan_items            plan_id, store_id, name, quantity, quantity_display
                      (text), unit, purchase_display (text, nullable),
                      category, is_checked, is_skipped, is_manual,
                      is_staple, is_liquid (copied from the catalog, like
                      is_staple), is_optional,
                      sources (jsonb: [{recipe_id, version_id, title,
                        raw_text, quantity, unit, multiplier}]),  -- see 4.8
                      position
                      -> this IS the grocery list. It's a snapshot.
```

Keys and secrets: only the anon key ships to the browser. The service-role key
lives only in the Netlify function's environment. Migrations live in
`supabase/migrations/*.sql` and are the source of truth for the schema; the
builder never edits the schema through the dashboard.

---

## 4. Features

### 4.1 Recipe library: search, filter, sort

**Search** (MUST)

- One text box. Matches against: active-version title, ingredient names, tag
  labels, notes, source domain. Case-insensitive, prefix-tolerant ("tomat"
  matches "tomatoes").
- Implementation: a generated `tsvector` column on `recipes` is not possible
  across tables, so use a SQL function `recipe_search_text(recipe_id)` and a
  materialized `search_text` column on `recipes` refreshed by triggers on
  `recipe_versions`, `recipe_ingredients`, and `recipe_tags`. Query with
  `to_tsquery('simple', 'tomat:*')`. GIN index on `search_text`.
- The library is small, so the client MAY load all non-archived recipes once
  (with tags and active-version title) and filter/sort locally for instant
  response, while search hits the server function. Either approach passes the
  tests; do not build both.

**Filters** (MUST)

| Family | Values (seeded) | Semantics |
|---|---|---|
| Cuisine | American, Southern, Cajun, BBQ, Mexican, Italian, Mediterranean, Chinese, Japanese, Thai, Korean, Vietnamese, Indian, Middle Eastern, Other | OR within family |
| Dish type | Burger, Tacos, Pizza, Grill, Soup, Salad, Pasta, Sandwich, Bowl, Sheet pan, Casserole, Stir-fry, Slow cooker, Instant Pot, Breakfast, Dessert, Side, Snack | OR within family |
| Protein | Beef, Chicken, Pork, Seafood, Turkey, Lamb | OR within family |
| Diet | Dairy-free, Gluten-free, Vegan, Vegetarian, Nut-free, Low-carb | AND within family (each is a constraint) |
| Ingredient | free text, e.g. "chicken thigh" | "contains" or "excludes"; matches normalized ingredient names of the active version |
| Flags | Favorites only, Never cooked, Archived | AND |

- Families combine with AND. Example: Cuisine ∈ {Mexican, American} AND Dish
  type ∈ {Grill} AND Diet ⊇ {Dairy-free}.
- Active filters render as removable chips above the list. Filter and sort
  state MUST live in the URL query string (`?cuisine=mexican,american&sort=-cooked`)
  so back button and sharing a link work.
- Users MAY add custom tags in the "Other" family from the edit screen.

**Sort** (MUST): Title A-Z, Recently added, Recently updated, Last cooked,
Most cooked, Total time (prep + cook). Default: Recently added. Direction
toggle.

**Result card** (two-column grid of tinted cards, see section 12): title,
one meta line (first two tags · total time), an "edited" badge if a variant
exists, and, when the recipe has an image, a 64 px rounded thumbnail at
bottom left. Recipes without an image leave that spot empty; there is no
placeholder graphic. Favorite and cooked count show on the detail page,
not the card. The arrow circle at bottom right opens the detail.

### 4.2 Automatic tagging

Tags are detected when a recipe is created or imported, and again on demand
("Re-detect tags" button). Detection never removes a user-added tag and never
re-adds a tag the user removed (that is what `is_suppressed` records).

**Sources, in order, all applied (union):**

1. Structured data from import: schema.org `recipeCuisine`, `recipeCategory`,
   `keywords`, `suitableForDiet` (e.g. `GlutenFreeDiet` → gluten-free,
   `VeganDiet` → vegan, `LowLactoseDiet` → dairy-free is NOT assumed).
   Each value is matched against `tags.label` and `tags.synonyms`
   case-insensitively; unmatched values are dropped, not turned into new tags.
2. **Keyword rules on the title** for cuisine and dish type, matched as
   whole words, case-insensitive, against the title and the import's
   `keywords` field. The synonym list lives in the `tags.synonyms` column so
   it can be edited without a deploy. Seed synonyms (the builder extends
   these; each family has a test):

   Cuisine
   - American: "classic", "diner", "meatloaf", "mac and cheese", "pot roast"
   - Southern: "southern", "fried chicken", "biscuit", "grits", "collard",
     "cornbread", "chicken and dumplings"
   - Cajun: "cajun", "creole", "gumbo", "jambalaya", "étouffée", "andouille",
     "dirty rice"
   - BBQ: "bbq", "barbecue", "barbeque", "pulled pork", "brisket", "ribs",
     "smoked"
   - Mexican: "mexican", "tex-mex", "taco", "enchilada", "carnitas", "burrito",
     "quesadilla", "fajita", "salsa", "tamale", "pozole", "birria", "elote"
   - Italian: "italian", "parmesan", "parmigiana", "marinara", "bolognese",
     "risotto", "lasagna", "carbonara", "alfredo", "piccata", "pesto"
   - Mediterranean: "mediterranean", "greek", "gyro", "tzatziki", "falafel",
     "hummus", "shawarma", "souvlaki"
   - Chinese: "chinese", "kung pao", "lo mein", "chow mein", "general tso",
     "szechuan", "sichuan", "orange chicken", "fried rice", "dumpling",
     "wonton", "mapo"
   - Japanese: "japanese", "teriyaki", "ramen", "udon", "katsu", "miso",
     "sushi", "yakitori", "donburi", "gyoza"
   - Thai: "thai", "pad thai", "curry" (green/red/yellow/massaman/panang),
     "tom yum", "tom kha", "larb", "satay"
   - Korean: "korean", "bulgogi", "bibimbap", "gochujang", "kimchi",
     "japchae", "tteokbokki"
   - Vietnamese: "vietnamese", "pho", "banh mi", "bun", "vermicelli bowl",
     "nuoc cham"
   - Indian: "indian", "curry" (when no Thai term also hits), "tikka",
     "masala", "korma", "vindaloo", "biryani", "dal", "naan", "paneer",
     "tandoori", "saag"
   - Middle Eastern: "middle eastern", "lebanese", "turkish", "persian",
     "kofta", "kebab", "tabbouleh", "za'atar", "harissa", "shakshuka"

   Dish type
   - Burger: "burger", "slider", "patty melt"
   - Tacos: "taco", "tacos", "tostada"
   - Pizza: "pizza", "flatbread", "calzone", "stromboli"
   - Grill: "grill", "grilled", "kebab", "skewer", "bbq"
   - Soup: "soup", "chowder", "bisque", "stew", "chili", "broth", "ramen",
     "pho", "gumbo"
   - Salad: "salad", "slaw"
   - Pasta: "pasta", "spaghetti", "penne", "fettuccine", "linguine",
     "rigatoni", "lasagna", "ravioli", "gnocchi", "mac and cheese", "noodle"
   - Sandwich: "sandwich", "sub", "hoagie", "wrap", "panini", "melt",
     "banh mi", "sloppy joe"
   - Bowl: "bowl", "poke", "grain bowl", "burrito bowl", "bibimbap"
   - Sheet pan: "sheet pan", "sheet-pan", "one pan", "one-pan", "tray bake"
   - Casserole: "casserole", "bake" (as in "chicken bake"), "hotdish",
     "gratin", "enchilada casserole"
   - Stir-fry: "stir fry", "stir-fry", "stirfry", "lo mein", "fried rice"
   - Slow cooker: "slow cooker", "crockpot", "crock pot", "slow-cooked"
   - Instant Pot: "instant pot", "pressure cooker", "instapot"
   - Breakfast: "breakfast", "brunch", "pancake", "waffle", "omelet",
     "omelette", "frittata", "french toast", "oatmeal", "granola", "hash"
   - Dessert: "dessert", "cake", "cookie", "brownie", "pie", "tart",
     "cheesecake", "pudding", "ice cream", "cobbler", "crumble"
   - Side: "side", "side dish", "roasted vegetables", "mashed potatoes",
     "rice pilaf", "cornbread", "biscuits"
   - Snack: "snack", "dip", "appetizer", "bites", "popcorn", "trail mix"

   A synonym can point at more than one tag ("bbq" → BBQ cuisine and Grill
   dish type; "pho" → Vietnamese and Soup). Cuisine tags are not exclusive:
   "Korean BBQ tacos" gets Korean, BBQ, Tacos.
3. **Ingredient rules** on normalized ingredient names of the original
   version:
   - Protein: presence of any term in a per-protein dictionary (beef: "beef",
     "ground beef", "steak", "chuck", "brisket", "short rib"; pork: "pork",
     "bacon", "ham", "sausage", "prosciutto"; seafood: "shrimp", "salmon",
     "cod", "tuna", "crab", ...). Multiple proteins → multiple tags.
     Vegetarian (one tag, in Diet; merged from a Protein duplicate in
     migration 0011) is applied only when no protein dictionary hits.
   - Diet tags are derived by **absence**: dairy-free when no ingredient hits
     the dairy dictionary (milk, butter, cheese, cream, yogurt, ghee, whey,
     half-and-half, sour cream, plus cheese names: parmesan, cheddar,
     mozzarella, feta, ...); gluten-free when none hit the gluten dictionary
     (flour, bread, pasta, noodle, soy sauce, breadcrumbs, tortilla (flour),
     couscous, barley, beer, ...); vegan when vegetarian AND dairy-free AND no
     egg/honey; nut-free when no nut dictionary hit.
   - Absence-derived diet tags are shown with a dotted outline and an "auto"
     tooltip until the user confirms them (tap → `source='user'`). Filters
     treat auto and confirmed tags the same; the visual is the only difference.
     This is a household convenience, not an allergy guarantee, and the UI
     says so once in the tag editor.
4. Dictionaries are plain TypeScript arrays in `src/lib/tagging/dictionaries.ts`
   with a unit test per family.

**Editing tags**: the recipe edit screen shows each family as a chip picker.
Removing an auto tag sets `is_suppressed=true` (row kept). Adding sets
`source='user'`. Tags belong to the recipe container, not to a version, so both
of you see the same tags regardless of which version you're viewing.

### 4.3 Recipe detail and manual entry

- Detail: image, title, version switcher (4.6), servings with a scale control,
  times, ingredients grouped by section, instructions as numbered steps
  (grouped by section if any), notes, tags, "cooked n times, last on <date>",
  buttons: Edit, Add to this week, Favorite, Archive, Re-detect tags, Export.
- **Source link** (MUST): when `recipes.source_url` is set, an external-link
  icon sits right after the title, with the source domain as its label
  ("seriouseats.com"). It opens the original page in a new tab
  (`target="_blank" rel="noopener noreferrer"`). Manual recipes show no icon.
  The same icon appears on the import preview and in the library row's
  overflow menu.
- Manual entry form: title, servings, prep/cook minutes, photo (4.4a),
  ingredients as a textarea one per line, instructions as a textarea one step per line
  (blank line separates sections; a line ending with ":" is a section header),
  notes. On blur, the ingredient textarea shows the parsed result beside it
  (qty / unit / name / prep) with inline correction. Saving creates the
  recipe, its `original` version, ingredients, and runs tagging.
- Edit, duplicate ("Save as new recipe"), archive (soft), unarchive.
- **The primary action does not live below the fold.** `RecipeForm` put its
  buttons after every field, so saving an import that needed no edits meant
  scrolling past the whole form to reach "Save recipe" — and the same for
  manual entry and for edit. The primary action sits in a bar that sticks to
  the top of the form, where a preview that is already right can be saved in
  one tap. A form with one action has it only there; a form with several (edit
  offers "Update original" and "Save as our version") keeps the primary one on
  top and the full row at the bottom, because choosing between them is a
  deliberate act that belongs after reading. The bar is top-anchored and not
  bottom-anchored because the floating pill nav owns the bottom of the screen
  (12), which is the same collision 13 notes for a banner.
- The same applies to **"Add to this week"** on recipe detail, which sits below
  the ingredients and steps. Arriving from the add screen of 4.5a, where the
  intent is already "put this on Monday", it is on top.
- **A save that fails says why, on the field that caused it.** Today every
  failure collapses into one toast, "Could not save the recipe. Try again.",
  because `onError` reports the error and then throws the text away. The same
  generic line covers a stale save, a refused permission and a validation
  problem, so there is nothing to act on and no way to tell which field is at
  fault. Two halves:
  - **Check before sending.** A missing title or an ingredient row with no name
    is caught in the form, marked with `aria-invalid` on the field itself —
    which already draws the `danger` ring — and named in a message beside it.
    Submit does not proceed, and the first bad field is scrolled to and focused.
    What is **not** a rule: a quantity or a unit. Both columns are nullable and
    plenty of real lines have neither ("Salt", "Shredded cheese", "to taste"),
    so nothing may reject a row for lacking them.
  - **Pass the reason through when it comes from the database.** The RPC raises
    with its own SQLSTATEs already (`BF409` for a stale save, `42501` for a
    version the caller may not edit, `22023` for malformed input, `P0002` for a
    missing recipe), and edit already maps `BF409` to a sentence of its own.
    Every path gets that treatment instead of one catch-all, and an error with
    no mapping shows its message rather than hiding it.

### 4.4 URL import

Server function `POST /.netlify/functions/import-recipe` with body `{ url }`
and the user's Supabase JWT in `Authorization`. The function verifies the JWT
(by calling `auth.getUser(jwt)` with the service-role client, which works with
both legacy and asymmetric signing keys, so no JWT secret is configured)
and returns a parsed recipe; it does not write to the database. The client
shows the preview and saves.

Extraction order, first hit wins:

1. **JSON-LD** `@type: Recipe`. Handle: `@graph`, `@type` as array, several
   JSON-LD blocks (parse each block in its own try/catch and skip the
   broken ones: trailing commas, HTML comments, and unescaped newlines
   inside strings are common in the wild), `recipeInstructions` as
   string / string[] / `HowToStep[]` /
   `HowToSection[]` (sections become instruction sections), `recipeYield` as
   number / string ("4 servings", "Makes 12") / array, `image` as string /
   object / array, HTML entities and `<br>` inside strings, `recipeIngredient`
   lines that are actually section headers ("For the sauce:").
2. **Microdata** (`itemtype` ending in `/Recipe`, `itemprop` fields).
3. **Heuristic**: heading matching /ingredients/i followed by a `ul`/`ol`;
   same for /(instructions|directions|method)/i. Response carries
   `confidence: 'low'`.
4. **Nothing**: return `{ title, confidence: 'none' }` and the client opens
   the manual form with the URL and title prefilled. Never fail silently.

**Everything is saved, nothing is re-fetched** (MUST). The import copies
the recipe into the database: title, ingredients, steps, yield, times, and
the image (4.4a). The source page is never contacted again unless the user
explicitly presses "Re-import". If the site takes the recipe down or moves
it, the app is unaffected; the external-link icon simply leads to a dead
page. The function also returns the raw extracted structured data, which the
client stores in `recipes.import_snapshot`, so a future parser improvement
can re-run over saved data without fetching.

Dedupe on normalized `source_url` (lowercase host, strip `www.`, strip
`utm_*`/`fbclid`/`ref` params, strip trailing slash and fragment). If a
recipe with that URL exists: offer "Open existing" or "Re-import" (replaces
the original version's content; variants are untouched; a warning notes that
the variant may now differ from a changed original).

Safety (MUST): `http`/`https` only; resolve the host and refuse loopback,
link-local, and RFC 1918 ranges; 8 s timeout; 2 MB response cap; at most 5
redirects, re-checking the host on each; browser-like User-Agent; reject
non-HTML content types except `application/ld+json`.

### 4.4a Recipe images

**Where the image comes from on import**, first hit wins:

1. Recipe `image` from JSON-LD or microdata: string, `ImageObject` (use
   `url` or `contentUrl`), or array (take the first; prefer the largest if
   width/height are given).
2. `<meta property="og:image">`, then `<meta name="twitter:image">`.
3. `<link rel="image_src">`.
4. Nothing: recipe saves with no image; placeholder shown; user can add a
   photo later.

Relative URLs are resolved against the page URL. The chosen URL is shown in
the import preview with a "use a different image" option.

**Copying it** (MUST): on save, the client calls
`POST /.netlify/functions/fetch-image` with `{ url }` and the user's JWT.
The function verifies the JWT, fetches the image with the same safety
rules as 4.4 (allowed hosts, 8 s timeout, 5 MB cap, `image/*` content type
only), and returns the bytes with their content type. The browser draws
the bytes onto a canvas (same origin now, so no taint), resizes so the
longest edge is 1600 px, encodes JPEG at quality 0.82, uploads to
`recipe-images/<household_id>/<recipe_id>.jpg` through the Supabase client
(storage RLS allows the household prefix), and sets `recipes.image_path`
and `image_source_url`. No image library runs on the server: `sharp` is a
native binary that needs bundler exceptions on Netlify and fails in
confusing ways, and this path avoids it entirely. The same canvas resize
is reused for phone photo upload below. The image URL from the site is
not used for display at any point.

Failure is non-fatal: the recipe is saved without an image, the detail page
shows the placeholder and a "Retry image" button, and the error is logged.
Re-import re-runs this step and overwrites the object.

**Photo upload for manual recipes** (MUST, phase 3): the edit form has a
photo field that opens the phone's camera or library (`<input type="file"
accept="image/*">`, with no `capture` attribute: `capture` hides the library on iOS). The client resizes on a canvas to
1600 px longest edge, JPEG 0.82, and uploads directly to the same bucket path
via the Supabase client (RLS allows it), then sets `image_path`. Also
available on imported recipes to replace the copied image. Removing a photo
deletes the object.

**Serving images**: the bucket is private. The client requests signed URLs
with a 7-day expiry and caches them in TanStack Query keyed by `image_path`;
one round trip per image per week. The library list requests them in one
batch call (`createSignedUrls`). Placeholder is an inline SVG, no request.

**Export** (4.10) includes images as a zip alongside the JSON, so a backup
is complete.

### 4.5 Weekly plan

- One plan per week per household, keyed on `week_start`. "This week" / "next
  week" are one tap. Week start day comes from `user_settings.week_start_dow`
  of whoever created the plan; default Sunday.
- **Calendar layout** (MUST): seven day rows starting on the user's week
  start, each labeled with weekday and date, plus an "Unscheduled" bucket at
  the bottom. Each day row holds one recipe card, the night's meal;
  Unscheduled holds as many as you like.
- **Days with no meal**: each day has a toggle. Off = no meal that night
  (eating out, leftovers); the row collapses to a single line with an
  optional note. Recipes cannot be dropped on an off day; toggling a day off
  that has recipes moves them to Unscheduled. Stored in `plan_days`.
- **Adding a recipe**: from the library ("Add to this week" → pick a day or
  Unscheduled) or from the plan's own "+" on a day row, which opens the
  **add screen** of 4.5a. A day's "+" is there only until the day has its
  meal, and a day that is off or already taken cannot be picked in either
  sheet. Set servings with the stepper below (default 4).
  The plan stores `version_id` = the adding user's active version (4.6)
  and shows "Chili — our version" / "Chili — original"; the version and
  servings can be changed from the card. The card carries the recipe's photo
  (4.4a) when it has one.
- **Rearranging** (MUST): nothing drags on the day rows — a card there is a
  link to its recipe, and a grip beside a 56 px photo left the title no room.
  "Rearrange", beside "Generate list", opens a sheet holding the whole week:
  seven night slots and the Unscheduled tray, each meal a card that drags to
  another night (`@dnd-kit/core`; touch sensor with a 200 ms hold so a tap is
  still a tap, the card itself `touch-action: none`, without which iOS Safari
  scrolls the page instead of dragging). Dragging is not the only way through:
  tap a meal to pick it up, then tap the night it moves to. Every card also
  keeps "Move to…" in its overflow menu, following the same rules, and
  "Move up / down" where a list holds more than one card (Unscheduled). A drop
  writes `day` and `position`; positions are renumbered 0..n within the
  affected days in one RPC (`move_plan_recipe`).
- **One meal a day** (MUST): a day row takes a single recipe, so a meal landing
  on a night that already has one **trades places** with it — Tuesday's dinner
  to Thursday sends Thursday's to Tuesday, and a meal swapped out of a night by
  an Unscheduled card takes that card's place in the tray. One RPC,
  `swap_plan_recipes`, exchanges the two cards' `day` and `position`. A meal
  landing on a night that is off turns the night on and drops its note
  (`move_plan_recipe`'s `p_turn_day_on`), so no slot in the sheet ever refuses
  a card. A week planned before this rule keeps showing every card it already
  has on a day, it just takes no more. Breakfast, lunch, and dinner slots are
  a later idea, not a v1 feature.
- **Servings, not multipliers** (MUST): the servings stepper starts at the
  recipe's own yield ("recipe makes 4"), so a recipe opens, and is added to
  the week, at 1x; the user adjusts from there (#77, replacing the household
  default servings and its Settings row). The multiplier is derived
  (`wanted / recipe_servings`, unrounded; the stepper moves one whole serving
  per tap, minimum 1)
  and stored; the user never types a multiplier. Recipes with unknown
  yield are planned at 1x, show "yield unknown", and have no stepper.
  A recipe opened from a plan card shows that card's servings and the day
  it is planned for, and a change there updates the card (a generated list
  regenerates once the taps settle), so the page, Cook mode and the list
  agree.
- Ad-hoc items typed directly into the list ("dish soap"), with a store
  picker defaulting to the household default store.
- **The active plan** (MUST): quick-add from anywhere (the Shop tab when no
  week is selected, the library's "add to list" on an ingredient, the
  home-screen shortcut) targets the current week's plan if its status is not
  `done`, otherwise next week's plan, created on demand. The target is shown
  in the quick-add box ("adding to next week") so it is never a surprise.
  One addition (P5-02, from use): the Shop tab also opens next week when this
  week has no generated list and next week has one. Planning next week and
  generating its list otherwise left the tab on this week's empty list, with
  nothing leading to the list just built. The plan screen's top bar opens the
  list for the week on screen, whichever week that is, and the shopping screen
  steps week to week like the plan does.
- **How was it?** For each recipe on a day that has passed, the plan card
  shows thumbs up / down. Sets `recipes.rating` (household-level in v1).
  Also editable from the recipe detail. Library filter "Would make again".
- "Copy last week" copies `plan_days`, `plan_recipes` (with day and
  position), and manual `plan_items`.
- Header shows "n dinners planned, m days off" and a "Generate list" /
  "Regenerate list" button that turns into a warning badge when the list is
  out of date (see section 6, data integrity).
- **Everything's cooked** (#133): a header button on the plan, any time the
  week has recipes, until the week is cooked (`plans.cooked_at`). It opens a
  sheet listing every card in plan order; cards whose recipe has no thumbs
  start ticked to move to next week. A ticked card asks "Add its ingredients
  to the list again" (default off). One RPC, `finish_cooking`, moves ticked
  cards to the end of next week's Unscheduled (version and servings kept;
  `plan_recipes.ingredients_bought` set when the answer is no, so the list
  generator leaves them out), then increments `cooked_count` and sets
  `last_cooked_at` on every recipe still on the week, once each. Idempotent:
  `cooked_at` is the guard.

### 4.5a Add a recipe to a day

The "+" on a day row used to open the library with `?pick=` parameters, which
left the nav pill in place and made the card a link to the recipe. Choosing a
meal therefore meant: tap "+", tap a card, read a whole recipe, scroll past
every ingredient and step, and only then reach "Add to Mon 21" at the bottom.
Four screens and a scroll to put a known recipe on a night.

Its own screen instead, at `/plan/:weekStart/add/:day` (`day` is 0-6 or `u` for
Unscheduled). Full screen with no nav pill, the way cook mode already is: this
is one errand with one way out, and a tab bar during it only invites leaving it
half-done.

- **Header**: "Add to Mon 21", from the same `dayLabel` the picker heading uses
  today, or "Add to Unscheduled". An X closes back to `/plan/:weekStart`.
- **Search and filter** as the library has them (4.1), because choosing from a
  hundred recipes without them is scrolling. Filter state stays in the URL like
  the library's does.
- **Tapping a card adds the recipe** and is the whole interaction. No opening
  the recipe, no confirming, no servings step first: the servings stepper and
  the version are already editable on the card in the plan afterwards, which is
  where someone who cares is looking anyway.
- **A one-tap add needs a one-tap undo.** Adding toasts "Added to Mon 21" with
  Undo, the pattern archive already uses. A mis-tap on a dense grid is cheap to
  make and must be cheap to take back.
- **An icon on the card opens the recipe** for when the choice is not obvious,
  at `/recipes/:id` with the day carried along, so its own add button finishes
  the job. That path stays for the deliberate case; it stops being the only one.
- **After a day's add the screen closes**, because a day holds one meal (1) and
  the "+" that opened it is now gone. Adding to Unscheduled leaves it open,
  since a pile takes more than one.

### 4.6 Recipe versions: original and edited

Every recipe has exactly one `original` version and zero or more `variant`
versions. Today every variant has `scope='household'` ("our version"). The
schema and RLS also support `scope='user'` for the public future; the v1 UI
never creates those, but nothing in v1 may assume they don't exist.

**Rules**

- **Original is immutable when imported.** If `recipes.source_url` is set, the
  original version has `is_locked=true`. Locked versions cannot be updated or
  deleted (enforced by an RLS policy and a `BEFORE UPDATE` trigger, not just
  the UI). Re-import (4.4) is the one path that replaces a locked original,
  done by the function's service role.
- **Original is editable by its author when manual.** For a recipe with no
  `source_url`, the original has `is_locked=false` and its `created_by` can
  edit it in place. Anyone else (future public case) gets a variant. The edit
  screen for an unlocked original offers two buttons: "Update original" and
  "Save as our version".
- **Edit creates or updates the variant.** Pressing Edit on a locked original,
  or on any recipe when the user is not the author, opens the editor prefilled
  from the version being viewed. Save upserts the variant for
  (`recipe_id`, `scope`, `scope_user_id`) where scope comes from
  `user_settings.edit_scope` (household in v1). `based_on_version_id` records
  what it was forked from. Ingredients are replaced wholesale on save (delete +
  insert inside one RPC, `save_recipe_version`).
- **Switching.** The detail screen shows a segmented control: "Original" |
  "Our version" (| "My version" later). Selecting one writes
  `recipe_view_prefs`. The choice is per user, so one of you can view the
  original while the other views the edited one.
- **Default view** when no pref row exists: the user's own `user` variant if
  any, else the `household` variant if any, else the original.
- **What's different.** When viewing a variant, an "n changes" link opens a
  side-by-side of ingredients and steps against the original, with added,
  removed, and changed lines highlighted. Line matching: ingredients by
  normalized `name`, steps by position. SHOULD, not MUST.
- **Revert.** "Delete our version" removes the variant (confirm dialog).
  Plans that referenced it keep working because `plan_items` is a snapshot;
  `plan_recipes.version_id` is set `ON DELETE SET NULL` and falls back to the
  original for display.
- **Tags** stay on the container (4.2). "Re-detect tags" runs on the version
  being viewed.
- **RLS for versions**: original and household-scoped versions are visible to
  all household members; a `user`-scoped version is visible only where
  `scope_user_id = auth.uid()`. Same for `recipe_ingredients` via join.
- **Going public later**: flipping `edit_scope` to `user` makes Edit produce
  personal variants; the household variant becomes read-only history. No
  migration needed. That is the whole point of storing scope now.

### 4.7 Generate the grocery list

For each `plan_recipes` row, load the ingredients of `version_id` (fallback
original). Recipes on days toggled off are still on the plan and still
counted; if you don't want it bought, remove it. For each ingredient,
optional ones included:

1. Scale `quantity` (and `quantity_max`) by `servings_multiplier`.
2. Normalize the name: lowercase, trim, singularize (`eggs` → `egg`), strip
   prep notes, apply `ingredient_catalog.aliases` → `canonical_name`.
3. If the catalog marks it `is_staple`, keep it and set `is_staple` on the
   item. Staples are never dropped: the point is to be reminded to check the
   pantry and buy more if low. Set `is_optional` on the item only when every
   contributing source line was optional; one required source makes the item
   required.
3a. Assign `store_id` from the catalog row, falling back to the household
   default store. Merging (step 4) happens within a store: the same
   ingredient assigned to two stores stays two rows, one per store.
4. Merge with an existing `plan_items` row of the same normalized name:
   - same unit, or both convertible within the same family: sum, then display
     in the largest unit that the total reaches a whole one of (`3 tsp` →
     `1 tbsp`, `4 cups` → `1 quart`, `16 oz` → `1 lb`). Below that threshold
     the unit stays as written: `3 cups` is `3 cups`, not `0.75 quart`.
     Unit families, in `lib/units.ts`:
     - US volume: tsp, tbsp, fl oz, cup, pint, quart, gallon
       (3 tsp = 1 tbsp, 2 tbsp = 1 fl oz, 8 fl oz = 1 cup, 2 cups = 1 pint,
       2 pints = 1 quart, 4 quarts = 1 gallon)
     - metric volume: ml, l (1000 ml = 1 l)
     - US weight: oz, lb (16 oz = 1 lb)
     - metric weight: g, kg (1000 g = 1 kg)
     US and metric volume are convertible to each other (1 cup = 236.6 ml),
     as are US and metric weight (1 oz = 28.35 g). The display family is the
     viewing user's `unit_system` when the total is convertible, otherwise
     the family the first ingredient used. Conversion happens at display
     time from the stored total, so two users with different settings see
     the same row in their own units.
     Mixed-number display (`1 ½ cups`), never `1.5 cups`. Quantities are
     stored as decimals, so ⅓ is 0.3333 and three of them sum to 0.9999:
     the formatter snaps to the nearest eighth or third (whichever is
     closer, tolerance 0.02) before rendering, so the result reads "1 cup".
     `lib/units.ts` owns this and has a test for it.
   - incompatible families (`1 cup` + `200 g`): one row, `quantity_display` =
     "1 cup + 200 g". Never convert volume↔weight.
   - **Liquids are the one exception** (owner decision, 2026-09-30). In a
     recipe, a bare `oz` of a liquid means a *fluid* ounce (`8 oz` of water is
     exactly 1 cup). When the catalog marks the ingredient `is_liquid` (a
     checkbox on the catalog entry in Settings; the starter set and every
     existing household's water, milk, cream, broth, stock, juice, oil, vinegar,
     wine, beer and soy sauce are marked), a line whose unit is exactly `oz` is
     counted as `fl oz`, so `1 cup water` + `8 oz water` is one row, `16 fl oz`.
     A liquid's total **always displays in `fl oz`** for US units (store labels
     use it), never rolled up to cups or quarts, and in `ml` / `l` for metric
     units; the item carries `is_liquid` so the list can do that at display
     time. Only a bare `oz` is read as fluid: `lb`, `g` and `kg` stay weight and
     their own part. A solid is never converted: `1 cup shredded cheddar` +
     `8 oz cheddar` stays `1 cup + 8 oz`. An ingredient with no catalog entry is
     not a liquid. The item's sources keep each line as the recipe wrote it
     (`8 oz water`), and the purchase hint still works from the total.
     Converting weight↔volume for solids still needs a per-ingredient density
     and is not done.
   - no quantity on either side: one row, no number.
   - countable units (none, "clove", "can", "egg"): sum and round UP to a
     whole number for display.
   - **Purchase hint.** If the catalog row has `purchase_unit` and the
     item's unit is convertible to it, set `purchase_display` to the total in
     that unit, rounded to a quarter: milk 3 cups with `purchase_unit='quart'`
     → "¾ quart"; 6 cups → "1 ½ quarts". If `purchase_size` is set, also
     show how many to buy, rounded up: `purchase_size=0.5` (half gallon) with
     6 cups → "1 half gallon". The list row reads "milk — 3 cups (¾ quart)".
     The cooking quantity is always shown; the purchase hint is secondary
     text. Not convertible (milk in grams) → no hint, no error.

5. Assign `category` from the catalog; unknown → "Other". When the user
   changes a category or store on the list, write it back to the catalog so
   the next list gets it right without asking.
6. Record every contributing ingredient line in `sources`: recipe id, the
   version used, the recipe title at generation time, the raw ingredient text,
   and the scaled quantity and unit. One entry per contributing line, so a
   recipe that lists onion twice appears twice. This feeds the item sources
   page (4.8).

**Regeneration** (MUST): regenerating after the plan changes must not lose
manual items or check state. Algorithm: compute the new set of recipe-sourced
items; for each, find an existing row by normalized name; update quantity /
sources / category, keep `is_checked` and `is_skipped`; insert new ones;
delete recipe-sourced rows whose name is no longer produced and that are not
`is_manual`; leave `is_manual` rows alone. Runs automatically when a recipe is
added, removed, re-scaled, or its version changed on the plan.

### 4.8 Shopping mode

- **Store tabs** (MUST): one tab per store in `stores.position` order
  (Winco, Costco), each showing "12 of 20" remaining. The last-used tab is
  remembered per device. A store with no items shows an empty state, not a
  hidden tab.
- Within a store, grouped by aisle in that store's `aisle_order` (default
  for both: Produce, Meat & Seafood, Dairy & Eggs, Bakery, Deli, Frozen,
  Pantry, Canned, Spices, Beverages, Household, Other; edit each store's
  order in Settings to match its layout). Each aisle is a tinted card in
  the color the design section assigns to that aisle, so a glance tells
  produce from dairy. Groups with no items are hidden.
- **Staples** render in their aisle with a pantry badge and the text "check
  pantry" under the name. They also appear in a collapsed "Staples" summary
  at the top of the store tab so you can skip the ones you have in one pass
  before walking the aisles.
- **Optional** items render in their aisle with an "optional" badge and
  slightly muted text. Still checkable and skippable like any item.
- Big tap targets (min 48 px). Checked items sink to the bottom of their group,
  struck through, 50% opacity. "Skip" = already have it (distinct from bought,
  shown greyed with a home icon).
- Quick-add box pinned at top of each tab; new items are `is_manual`,
  store = the current tab, named as typed with the first letter capitalised
  (plurals kept). The category is the catalog's for the item's list key
  (plurals and aliases), else "Other" with a 48 px "Pick aisle" chip on the
  row: one aisle tap files it and writes it back to the catalog under that
  key, so the next add is automatic. A name already on the tab's list (same
  key) is not added twice: that row is un-ticked and un-skipped instead (#73).
- Realtime: subscribe to `plan_items` for the active plan via Supabase
  Realtime. The migration that creates the table must also run
  `alter publication supabase_realtime add table plan_items`; without it
  nothing arrives and no error is raised. Optimistic toggle with TanStack
  mutation; on failure, roll back and toast. Retry up to 3 times with
  backoff on network errors. Your own writes echo back through the
  subscription: keep a set of item ids with a pending local mutation and
  ignore incoming events for those ids until the mutation settles,
  otherwise a fast double tap flickers or reverts.
- **A dropped channel must not look like a synced one.** `navigator.onLine`
  stays true when only the websocket dies, so neither the offline banner nor
  a reconnect refetch notices, and the list sits there looking current while
  the other phone ticks items off. Read the status `subscribe()` reports:
  supabase-js rejoins by itself, so every rejoin refetches to pick up what was
  missed, and while the channel is down the items query polls. No banner for
  it — polling keeps the list right instead of explaining that it is wrong,
  and the two cases that need a screen already have one (offline banner,
  paused-project gate).
- Each row: checkbox, "2 yellow onions" in cooking units, purchase hint if
  any, and, when the item came from at least one recipe, a small link icon at
  the end of the name. Tapping the row toggles checked; tapping the icon
  navigates to the item sources page. Manual items have no icon.
- Long-press (or the "…" on desktop) → sheet with quantity, category picker,
  store picker ("Move to Costco"), skip, delete. Store and category changes
  write back to the catalog.
- **Item sources page** (`/plan/:weekStart/shop/item/:itemId`) (MUST): header
  is the item name and total ("Yellow onion — 2"). Below it, one row per
  entry in `sources`, grouped by recipe: recipe title, the scaled quantity
  for that recipe ("1 onion"), and the raw ingredient line as written ("1
  large yellow onion, diced"). Each recipe row is a link to
  `/recipes/:id?version=<version_id>` so it opens the version the plan
  actually uses. Back returns to the list with scroll position and check
  state intact. If the plan is regenerated while this page is open, it
  re-renders from the new `sources`; if the item was removed, it shows "No
  longer on the list" with a back link.
- Each store tab has "Done at Winco" which checks nothing but collapses the
  tab; "Finish shopping" at the bottom of the list sets status `done` and
  offers to roll unchecked, unskipped items into next week's plan as manual
  items, keeping their store. It does not touch cooked stats; "Everything's
  cooked" on the plan does (4.5, #133).

### 4.9 PWA

`manifest.json`, icons, `display: standalone`. Service worker caches the app
shell only (Workbox via `vite-plugin-pwa`). Data is always live. Full offline
editing is LATER.

### 4.10 Export

"Export everything" downloads a JSON file: recipes with all versions,
ingredients, tags, catalog, plans. "Import from export" restores into an empty
household. Not a sync mechanism.

---

## 5. Auth and access

- Google sign-in, or email and password, via Supabase Auth. Session
  lifetime: refresh tokens enabled, so you are not logging in in the store.
  The sign-in screen doubles as the sign-up screen (email, password of at
  least 8 characters, confirm). No in-app password reset; the owner resets
  passwords from the Supabase dashboard.
- Leave public sign-ups **on**. Disabling them rejects a Google account
  that was not pre-created, and pre-creating one to match a Google identity
  is fiddly. Both owners sign in once with Google; a follow-up migration
  (`0005_household_members.sql`) then inserts their `auth.users` ids into
  `household_members`. The seed migration (`0004_seed.sql`) holds everything
  that does not need a user id and runs before anyone has signed in. Nobody else
  can see anything, per the next bullet.
- Every new account (email or Google) starts **pending** in
  `account_approvals` (`0023_account_approvals.sql`). The owner approves one
  by setting `approved_at` in the Supabase Table Editor; the admin portal of
  section 14 moves that into the app, along with placing an approved account
  in a household. Existing household members were approved by the migration.
- An authenticated user with no household membership sees nothing else but:
  "Waiting for approval" while pending, or "Set up your household" once
  approved. `create_household(name)` makes the household, adds the caller as
  owner, and seeds one default store and the 0004 starter catalog; it refuses
  pending accounts and accounts already in a household. RLS guarantees the
  rest even if the UI is bypassed, and the Netlify functions that fetch pages
  or images refuse a token whose user has no household. Inviting members into
  an existing household is later work, and section 14 is where an admin does
  it on their behalf in the meantime.

---

## 6. Edge cases

**Import**

- No structured data, paywalls (NYT Cooking), JS-rendered pages, Cloudflare
  403. Fallback is always the manual form with title prefilled.
- Video-only recipes (TikTok, Instagram, YouTube): store URL + manual entry.
- Roundup pages with several `Recipe` nodes: take the first, say so in the
  preview, let the user pick from the others if fewer than 10.
- Ingredient quirks: unicode fractions (½), ranges ("2-3 cloves"), "to taste"
  (quantity null), "juice of 1 lemon" (name "lemon", prep "juice of"),
  "1 (14 oz) can black beans" (qty 1, unit "can", name "black beans", note
  "14 oz"), "salt and pepper" (two ingredients), inline section headers,
  metric units, non-English pages (import as-is; tagging will mostly miss).
- **The amount given twice**, metric and US, either after a slash
  ("500 g / 1 lb beef") or in brackets ("3 cups (360g) flour"): keep the one
  matching the importing user's `unit_system` and drop the other, which is a
  duplicate and never part of the name. The site's own pairing is the author's
  shopping number, so taking it beats converting: converting 500 g renders
  1.1 lb where the author wrote 1 lb. This is the one place the unit setting
  reaches stored data, and only because there is a choice to make; a line with
  one amount is stored as written and converted at display time (4.7). Two
  measured units in different systems is the test, so "(2 packets)" and
  "(Note 2)" are left to their own cases. Applies to the manual form too,
  since a pasted line can carry both.
- WP Recipe Maker, which a large share of food blogs run, puts the prep in a
  trailing parenthetical and leaves the comma in: "1 onion (, finely chopped)",
  "Shredded cheese ((Note 3))", "Taco sauce ((optional))". The parenthetical is
  the prep note; one level of nesting unwraps, a genuinely nested note
  ("2 cloves garlic (minced (or sub oil))") stays whole. "1 tsp EACH cumin,
  paprika" is one amount shared by several ingredients, one row each.
- Images: copied into storage at import (4.4a), so a site removing or
  moving its photo does not affect the app. A site that blocks image
  fetches with a 403 leaves the recipe imageless with a retry button; the
  user can upload their own photo instead.
- Source page removed or moved: the recipe is unaffected because all content
  and the image were copied at import. The external-link icon may lead to a
  dead page; that is expected and needs no handling.
- Image that is not really the recipe (site logo, author headshot from
  `og:image`): the preview shows the chosen image so the user can swap it
  before saving.
- Same URL imported twice: dedupe flow in 4.4.
- LATER: bookmarklet / Android share-target that posts the page's JSON-LD from
  the user's own browser, sidestepping bot-blocking.

**Tagging**

- A recipe that hits two cuisines ("Korean BBQ tacos") gets both; the user
  removes one if they care.
- Absence-derived diet tags can be wrong when an ingredient is named unusually
  ("queso fresco" must be in the dairy dictionary). Dictionaries are tests'
  responsibility; the "auto" outline is the UI's honesty about it.
- A variant that removes the dairy does not automatically change the
  container's tags. The user taps "Re-detect tags" on that version if wanted.
- Synonym collisions ("grilled cheese" → Grill and Sandwich): acceptable;
  both apply.

**Versions**

- Re-import changes the original underneath an existing variant. The variant is
  untouched; the detail screen shows a one-time notice "Original was updated
  on <date>".
- Author edits an unlocked manual original after a variant exists: allowed;
  same notice.
- Deleting a variant that a current plan references: allowed; plan shows
  original and the list snapshot is unchanged until regenerated.
- Two people editing the same household variant at once: last save wins.
  Include `updated_at` in the save RPC and reject with a "someone else saved
  first, reload?" error if it differs (SHOULD).

**Aggregation**

- Same thing, different names (scallion / green onion, cilantro / coriander,
  egg / eggs): catalog aliases, which grow as you correct them.
- Three recipes each needing 1 cup of milk produce one row, "milk — 3 cups
  (¾ quart)", not three rows and not 24 oz. The rollup to quarts only happens
  at 4 cups; the purchase hint is what tells you one quart covers it.
- The seed catalog ships purchase units for the obvious ones: milk, cream,
  buttermilk, broth (quart); flour, sugar, rice (lb); butter (lb, size 1);
  eggs (dozen, size 12). Everything else is added as you go.
- Fractional discrete items after scaling: round up.
- Recipe quantity vs. purchase quantity: the list says "tomato paste (3
  tbsp)", not "0.5 can". The number is a hint.
- Optional ingredients are on the list, badged. An item that is optional in
  one recipe and required in another shows no badge.
- Staples are on the list, badged, never dropped. Skip is the expected action
  when the pantry is stocked.
- Two stores: an ingredient's store is a catalog default, learned from the
  first time you move it. Nothing is ever needed at both stores from one
  plan; if you truly want it at both, add a manual item to the second.
- Metric display is a per-user view setting. Stored quantities are whatever
  the recipe said; nothing is converted on write.
- A recipe on a day that is later toggled off moves to Unscheduled and stays
  on the list. The plan header shows the count so it is visible.
- Sub-recipes: LATER (`recipe_components` table).

**Data integrity**

- Editing a recipe after generating the list does not change the list until
  regenerated; the plan screen shows a "list is out of date" banner when a
  referenced version's `updated_at` is newer than the plan's last generation.
- Archived recipes stay attached to plans and history.
- Concurrent check-offs: last write wins per item; realtime keeps screens in
  sync, and 4.8 says what happens when the channel silently drops.

**Ops**

- Supabase auto-pause: Netlify scheduled function every 3 days (section 2
  explains why not GitHub Actions).
- Dates: `week_start` and `plan_days.day` are handled as date strings
  (`YYYY-MM-DD`) end to end, never as JavaScript `Date` objects converted
  with `toISOString()`, which shifts to UTC and makes "this week" wrong
  after 5 pm Pacific. Use `date-fns` `format` / `parseISO` with local
  time only.
- Function timeouts: Netlify functions are killed at 10 s. Every outbound
  fetch inside one uses an 8 s abort so the function returns a clean error
  instead of dying.
- iOS: the nav pill and any bottom sheet add `env(safe-area-inset-bottom)`
  to their bottom offset, and `index.html` sets `viewport-fit=cover`;
  wake lock needs iOS 16.4+ and degrades to nothing on older.
- Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in Netlify build env;
  `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` only in
  the function env.

---

## 7. Screens

1. **Sign in** — Google button, then email and password with a toggle to
   create an account.
2. **Library** (`/recipes`) — search box, filter button opening a sheet with
   the six families, sort menu, chips row, result list, FAB "+ Add" with
   "From URL" / "Manually".
3. **Import preview** (`/recipes/import`) — URL box, fetch, editable preview,
   Save.
4. **Recipe detail** (`/recipes/:id?version=`) — as in 4.3 with the version
   switcher and the external source link. A `version` query param overrides
   the saved view preference without changing it.
5. **Recipe edit** (`/recipes/:id/edit?version=`) — form from 4.3, tag pickers
   from 4.2, save buttons from 4.6.
6. **Plan** (`/plan/:weekStart`) — calendar of seven day rows with meal
   toggles, one recipe card a day with its photo, multiplier, and version,
   Unscheduled bucket, ad-hoc items with store picker, "Rearrange" (the
   drag-and-drop sheet of 4.5), "Generate / Regenerate list", "Go shopping".
7. **Shopping** (`/plan/:weekStart/shop?store=`) — 4.8, store tabs.
6a. **Add a recipe to a day** (`/plan/:weekStart/add/:day`) — 4.5a. Full
   screen, no nav pill: "Add to Mon 21", search and filter, an X to close, and
   a tap on a card adds it with an Undo toast.
7a. **Item sources** (`/plan/:weekStart/shop/item/:itemId`) — 4.8.
8. **Settings** (`/settings`) — week start, unit system, stores (add,
   rename, reorder, set default, per-store aisle order), staples list,
   catalog editor (alias → canonical → aisle → store → purchase unit and
   size), export/import, sign out.

Mobile first at 390 px wide; the layout must also be usable at desktop width
(max content width 720 px, centered). Visual design is specified in section
12.

9. **Cook mode** (`/recipes/:id/cook?version=&servings=`) — phase 3. Full
   screen, larger type, wake lock so the screen stays on
   (`navigator.wakeLock.request('screen')`, re-acquired on visibility
   change), one step at a time with big previous / next targets, a
   collapsible ingredient panel scaled to the chosen servings, step
   ingredients highlighted when a step mentions them (simple substring match
   on ingredient names). Exit returns to the detail page.

10. **Home** (`/`) — public, outside `AuthGate`. What the app is, what it
    does with screenshots of the demo household, what it is not, and
    "request access". A signed-in visitor is sent to `/recipes`. Section 15.
11. **Admin portal** (`/admin`) — the pending-account queue, household
    membership, copying recipes between households and to the curated set,
    and the system's state. Reached from a Settings row that only an admin
    sees, and every action refused by RPC for anyone else. Section 14.

---

## 8. Phases and acceptance criteria

**Phase 0 — Foundations**

- Vite + React + TS + Tailwind scaffold; Netlify deploy of the empty shell.
- Supabase project; all migrations from section 3 applied; seed migration for
  the household, global tags, stores, default catalog; members migration after
  first sign-in.
- Google sign-in works end to end on the deployed URL. One-time manual
  setup, done by the owner with the builder's instructions:
  1. Google Cloud Console → new project → APIs & Services → OAuth consent
     screen: External, app name, support email; add both household emails
     as test users (Testing mode is fine; no verification needed for the
     email and profile scopes).
  2. Credentials → OAuth client ID (Web): authorized JavaScript origin =
     the Netlify URL and `http://localhost:5173`; redirect URI =
     `https://<project>.supabase.co/auth/v1/callback`.
  3. Supabase → Authentication → Providers → Google: paste client ID and
     secret. Authentication → URL configuration: site URL = Netlify URL,
     redirect URLs include the Netlify URL and localhost.
  4. Authentication → Settings: leave "Allow new users to sign up" on
     (section 5). After both owners have signed in once, copy their user
     ids into the members migration.
  5. **Test on a real iPhone before anything else is built**: install the
     deploy to the home screen, then sign in from inside the installed app.
     iOS keeps separate storage for Safari and the installed app, so a
     Safari sign-in does not carry over, and the OAuth redirect must return
     into the installed app. If it does not, switch the sign-in call to
     stay in the same window (`skipBrowserRedirect: false`, redirect to the
     app URL) and re-test before continuing.
- Error reporting: Sentry free tier (5k events/month) wired into the React
  app and both Netlify functions, with the release tagged by the Netlify
  commit SHA. If Sentry is not wanted, the fallback is `console.error` in
  the browser and Netlify function logs, and section 4.4a's "retry image"
  button is the only signal an image copy failed.
- Keep-alive Netlify scheduled function deployed; its first run visible in
  the function log.
- Hosting URL: `basketful.netlify.app` (or the nearest free variant) unless a custom domain is bought
  (about $10/year, the only paid item anywhere in this plan). Netlify
  handles DNS and HTTPS for a custom domain at no charge.
- Done when: both users can sign in on their phones and see an empty library.

**Phase 1 — Recipes**

- Manual create/edit/archive, ingredient parser with preview.
- Import function with all four extraction tiers, dedupe, and safety checks.
- Image extraction with og:image fallback, and copying into Supabase Storage
  via the fetch-image function and a client-side canvas resize. Signed-URL display.
- Original + household variant, switcher, view prefs, locked originals.
- Auto-tagging with editable chips.
- Library search, filters, sort, URL-state.
- Done when: the tests in section 10 for parsing, tagging, versions, and
  filters pass, and importing 10 real recipe URLs from different sites yields
  a correct preview for at least 8. Use these ten, saving each page's HTML
  as a fixture under `netlify/functions/lib/extract/__fixtures__/` on first
  fetch so tests never hit the network:
  1. allrecipes.com (JSON-LD, `@graph`)
  2. seriouseats.com (JSON-LD, `HowToSection`)
  3. budgetbytes.com (WordPress Recipe Maker JSON-LD)
  4. foodnetwork.com (JSON-LD, `@type` array)
  5. bonappetit.com (JSON-LD, yield as string)
  6. simplyrecipes.com (JSON-LD)
  7. smittenkitchen.com (WordPress, older markup; may land on heuristic)
  8. kingarthurbaking.com (JSON-LD, metric and US both present)
  9. any small WordPress food blog with the Tasty Recipes plugin
  10. cooking.nytimes.com — expected to fail on paywall; the test asserts
      the graceful `confidence: 'none'` path, not a parsed recipe.

**Phase 2 — Plan and list**

- Calendar plan with day toggles, drag reorder and the menu fallback,
  multiplier, version choice, ad-hoc items, copy last week.
- List generation and regeneration per 4.7, including store assignment,
  staple and optional flags.
- Shopping mode with store tabs, realtime and optimistic updates.
- Done when: the merge, regeneration, and move tests pass; a check-off on
  one phone shows on the other within 2 seconds; and dragging a recipe from
  Tuesday to Thursday on a phone works without scrolling the page.

**Phase 3 — Polish**

- PWA, per-store aisle ordering, metric display, roll-over of unbought
  items, cooked stats, export / import (with images), "what's different"
  view, settings screen.
- Photo upload from the phone for manual recipes and to replace an imported
  image.
- Cook mode (screen 9), "How was it?" ratings, "Would make again" filter.
- Curated Basketful recipes: global `recipes` rows (`household_id` null,
  like global seed tags), readable by every signed-in user and writable by
  no one, loaded by a seed migration. They show in the library under a
  "Basketful" filter. "Add to our library" copies one into the household as
  a normal recipe via `save_recipe_version`; the copy is not linked back, so
  versions and RLS stay household-only. Curated content is written for
  Basketful or links to its source; imported recipes from other sites are
  never redistributed.

**LATER**: bookmarklet import, more than one meal slot per day,
photo-to-text, nutrition, per-user variants UI, a third store, a shared or
community recipe library across households (needs public sign-up, per-user
variants, and moderation first).

---

## 9. Repo layout and conventions

```
/
  src/
    app/                shell, routes (pages.tsx), providers, error boundary,
                        schema and offline gates, motion
    components/         shared UI; ui/ holds the restyled shadcn primitives
    features/
      admin/            owner-only portal (section 14)
      auth/
      home/             public home page (section 15)
      plans/            weekly plan, item sources, and the shopping list
      recipes/          library, detail, edit, import preview, Cook mode
      releases/         version, release notes, What's new
      settings/
      tagging/          dictionaries.ts, detect.ts (pure)
    lib/
      supabase.ts       the client; no other lib/ module calls Supabase
      ingredients/      parse, normalize, merge, step matching (pure)
      migrations/       schema version and migration-claim checks (pure)
      units.ts          conversion tables (pure)
      urls.ts           normalizeSourceUrl (pure)
                        plus small browser helpers (online status, wake
                        lock, service worker)
    types/database.ts   generated by `npm run db:types`
  netlify/functions/
    import-recipe.mts, reimport-recipe.mts, fetch-image.mts
    keepalive.mts       scheduled, every 3 days
    lib/extract/        jsonld, microdata, wprm, heuristic (pure)
  supabase/
    migrations/*.sql    the only way the schema changes; claims in CLAIMS.md
    tests/              pgTAP, run by `npm run test:db`
    seed.sql            local stack only
  e2e/                  Playwright, an iPhone 13 in WebKit
  scripts/              check-export.mjs, netlify-local.sh
  docs/                 specs/, design/, admin and native-iOS notes
  netlify.toml
  PLAN.md
```

- Pure logic (`lib/` apart from `supabase.ts` and the browser helpers,
  `tagging/`, `extract/`) takes plain data in and returns plain data out,
  with no Supabase calls, so it is unit-testable without a database.
- Database writes that touch several tables go through Postgres RPC functions
  (`save_recipe_version`, `generate_plan_items`, `finish_plan`) so they are
  atomic. The client never does multi-table writes itself.
- Regenerate `types/database.ts` after every migration.
- Strict TypeScript, ESLint, Prettier. CI runs on every PR and on `main`:
  lint, typecheck, and Vitest; the pgTAP tests; and the Playwright suite.
  Netlify builds a deploy preview for every PR.

---

## 10. Test plan

The builder writes these before or alongside the feature. Each bullet is at
least one test.

**`lib/ingredients/parse.ts`**

- "2 cups all-purpose flour, sifted" → qty 2, unit cup, name "all-purpose flour", prep "sifted"
- "½ tsp salt" and "1 1/2 cups milk" → 0.5 / 1.5
- "2-3 cloves garlic, minced" → qty 2, max 3, unit clove
- "1 (14 oz) can black beans, drained" → qty 1, unit can, name "black beans", note contains "14 oz"
- "salt and pepper to taste" → two ingredients, qty null
- "juice of 1 lemon" → name "lemon"
- "For the sauce:" → section header, not an ingredient
- "Optional: chopped cilantro" → is_optional true
- "500 g / 1 lb beef" → qty 1 unit lb for a US reader, 500 g for a metric one; "3 cups (360g) flour" likewise, and "(360g)" never stays in the name
- "1 onion (, finely chopped)" → name "onion", prep "finely chopped"; "Taco sauce ((optional))" → is_optional true
- "1 tsp EACH cumin powder, paprika" → two ingredients, 1 tsp each

**`lib/ingredients/normalize.ts`**

- eggs → egg; tomatoes → tomato; "green onions, sliced" → green onion
- alias lookup: scallion → green onion when catalog says so
- unknown name passes through unchanged

**`lib/ingredients/merge.ts`**

- 2 cup + 1 cup flour → 3 cup
- 3 tsp + 1 tbsp → 2 tbsp (display in larger unit)
- 1 cup + 1 cup + 1 cup milk → "3 cups", one row (does not roll up to quart)
- 2 cups + 2 cups milk → "1 quart"; 2 cups + 3 cups → "1 ¼ quarts"
- 8 fl oz + 1 cup → "2 cups"; 250 ml + 1 cup → "486 ml" (first family wins)
- 12 oz + 4 oz → "1 lb"
- 0.5 cup → "½ cup"; 1.5 cups → "1 ½ cups" (mixed numbers, no decimals)
- purchase hint: 3 cups milk with purchase_unit quart → "¾ quart"; 6 cups
  with purchase_unit quart and purchase_size 0.5 → "1 ½ quarts, buy 1 half
  gallon"; 200 g milk with purchase_unit quart → no hint
- 6 eggs with purchase_unit dozen, size 12 → "buy 1 dozen"; 13 eggs → 2
- 1 cup + 200 g flour → one row, display "1 cup + 200 g"
- 1 egg + 1.5 egg (after scaling) → 3 egg (rounded up)
- staple "salt, 1 tsp" is kept and flagged `is_staple`
- "optional: cilantro" from one recipe → `is_optional`; the same cilantro required by a second recipe → merged row is not optional
- onion with catalog store Costco + onion from a recipe with no catalog row → two rows, one per store, not merged
- display: total stored as 3 cups renders "3 cups" for a US user and "710 ml" for a metric user; 500 g renders "1.1 lb" for a US user
- regeneration keeps `is_checked` on a row that still exists, deletes a row whose recipe was removed, never touches `is_manual` rows
- regeneration keeps a manual item's `store_id`; a recipe item whose catalog store changed moves to the new store

**`features/plans/move.ts`** (pure reorder logic behind `move_plan_recipe`)

- move within a day renumbers positions 0..n with no gaps
- move from Tuesday to Thursday at index 1 shifts the existing Thursday cards down
- toggling a day off moves its recipes to Unscheduled, appended in order
- copy last week reproduces days, positions, and off days

**`features/tagging/detect.ts`**

- title "Grilled Chicken Tacos" → Grill, Mexican, Chicken
- ingredients [ground beef, cheddar, flour tortilla] → Beef; not Dairy-free; not Gluten-free
- ingredients [chickpeas, olive oil, lemon] → Vegetarian, Vegan, Dairy-free, Gluten-free, Nut-free
- "queso fresco" counts as dairy
- suppressed tag is not re-added on re-detect; user tag survives re-detect
- schema.org `suitableForDiet: GlutenFreeDiet` → Gluten-free

**`netlify/functions/lib/extract/`** (fixtures: saved HTML from the 10 sites in section 8)

- JSON-LD in `@graph`; `@type: ["Recipe", "NewsArticle"]`; `HowToSection` instructions; `recipeYield: ["4", "4 servings"]`; ingredient line that is a header
- microdata-only page
- heuristic page returns `confidence: 'low'`
- page with nothing returns `confidence: 'none'` and title
- SSRF: `http://127.0.0.1`, `http://10.0.0.1`, `file:///etc/passwd`, and a redirect to a private IP are all rejected
- dedupe: `https://www.example.com/recipe/?utm_source=x#top` and `https://example.com/recipe` normalize equal
- image extraction: JSON-LD `image` as string / `ImageObject` / array picks the right URL; page with no recipe image falls back to `og:image`; relative image URL resolves against the page URL; page with neither returns `image: null`
- fetch-image: rejects a request without a valid JWT; rejects a non-image content type; a 403 from the image host returns an error and the client leaves `image_path` null with the recipe saved
- `lib/images/resize.ts`: output is JPEG with longest edge ≤ 1600 px

**Database (pgTAP or Vitest against a local Supabase)**

- member of household A cannot read recipes of household B
- locked original cannot be updated by anyone through the anon role
- unlocked manual original can be updated by its author, not by the other member
- `user`-scoped variant is invisible to the other member
- `save_recipe_version` replaces ingredients atomically
- `finish_cooking` increments `cooked_count` exactly once when called twice,
  and only for recipes still on the week; `finish_plan` leaves it alone
- a member of household A cannot upload to or read `recipe-images/<household B>/…`

**Playwright smoke (against a deploy preview)**

- sign in → import a URL → save → recipe appears in library with tags
- edit → save as our version → switcher shows both → filter by tag finds it
- add two recipes to this week → generate → shopping mode → check an item →
  reload → still checked
- two recipes each calling for one onion → list shows "yellow onion — 2" with
  a link icon → icon opens the sources page listing both recipes with "1"
  each → tapping a recipe opens its detail → the source-site icon is present
  for an imported recipe and opens in a new tab; absent for a manual recipe

---

## 11. Assumptions and open questions

Decided:

- US units by default; metric is a per-user display setting. It also decides
  which amount an import keeps when the page gives both (6), the only case
  where it reaches stored data.
- Week starts Sunday; configurable per user.
- Calendar plan with per-day meal toggles and drag reordering.
- Two stores, Winco (default) and Costco, with a catalog-learned store per
  ingredient.
- Google sign-in for both accounts.
- Staples stay on the list, flagged. Optional ingredients stay on the list,
  flagged.
- Variants are household-shared in v1; personal variants come with the public
  release.

Decided in this round (defaults the builder uses unless changed):

- Servings stepper with a household default of 4 (a four-person
  household) instead of a raw multiplier.
- Quick-add targets the current week unless it is done, then next week.
- Cook mode and thumbs ratings in phase 3.
- Sentry free tier for errors.
- Ten named import fixture sites.
- App name: **Basketful**. Kept as one constant (`APP_NAME`) plus the
  manifest and icon.
- Google OAuth set up by the owner from the phase 0 checklist.

Still open, none blocking:

1. **Custom domain.** Netlify subdomain until told otherwise.
2. Which items should the seed catalog send to Costco by default? Deferred
   by the owner; everything starts at Winco and gets moved once from the
   list. Revisit after a few weeks of use.
3. **Duplicate recipes across households.** Two households importing the
   same link produce two independent copies: two `recipes` rows, two
   originals, two ingredient sets, two snapshots, two image objects. That
   is deliberate (4.4: everything is saved, nothing is re-fetched) and the
   unique index is `(household_id, source_url_normalized)`, so the copies
   never collide. It stays that way while this is a two-person household,
   which wastes nothing worth reclaiming. Section 13 records the options
   for a public release and the measurements behind them.

---

## 12. Design

**Visual reference**: `docs/design/reference-dribbble.jpg`, a mental
health app shot the owner picked for its cards and colors. The mockups
drafted from it live in `docs/design/mockups/` (one `.dc.html` per screen,
generated by `gen.py`) and on the design canvas at
https://claude.ai/code/artifact/f5e729c0-181e-46e5-9309-1b50dd53f45e.
The canvas is the visual source of truth; the values below are lifted from
it so the builder does not infer them from pixels.

`docs/STYLE.md` is the style guide built on this section: the dark values,
measured contrast, component anatomy, copy, and code style.

**Feel**: soft and warm. A blush off-white ground, large pastel cards with
generous radii, black used sparingly for the one primary action and the
active nav tab, olive green as the "done" and "on" color. Headings mix a
regular weight with a bold phrase. Photos are absent from the mockups by
choice: recipe cards carry a tint per recipe (assigned round-robin from
the card palette on create, editable). A recipe photo, when present, shows
as a small 64 px thumbnail on the library card, a 56 px one on the plan
card, and full-width on the detail page. Never decorative at the cost of tap size or
contrast.

**Navigation**: a floating white pill at the bottom of every top-level
screen, 22 px above the safe area, holding four 56 px icon tabs: Recipes,
Plan, Shop, Settings. The active tab is a black 20 px-radius square with a
white icon. Shop opens the active plan's list directly. The top bar is the
basket mark (the app icon's basket as a 36 px olive outline) on the left and one or two 44 px white circle buttons
on the right (search, add, overflow); pushed pages replace the mark with a
44 px circle back button. On desktop the pill becomes a left rail. Sheets
slide up from the bottom for pickers and item details.

**Components**: Tailwind plus shadcn/ui (Button, Sheet, Tabs, Checkbox,
Badge, Input, DropdownMenu, Dialog, Toast, Skeleton), restyled to the
tokens below. Icons from Lucide at 1.8 px stroke. No other UI libraries.
Drag and drop via dnd-kit as in 4.5. Recurring shapes from the mockups:

- Card: 24 px radius, 18 px padding, tinted fill, no border, no shadow.
  Recipe cards are 196 px tall and carry a 36 px circle in a darker shade
  of their tint with an arrow icon at bottom right; when the recipe has an
  image, a 64 × 64 px thumbnail with 18 px radius sits at bottom left
  (served from the stored copy via signed URL, `object-fit: cover`).
- Pill button: 52 px tall, 26 px radius, black fill, white 15 px 600 text.
  Secondary action beside it is a 52 px olive circle with a white icon.
- Chip: 22 px radius, 10 × 16 px padding, white; selected = black with
  white text. Filter chips scroll horizontally.
- Segmented control (version switcher, store tabs): a white pill with 5 px
  padding; the selected segment is black with white text.
- Stepper: a tinted pill holding two 32 px white circles and the number.
- Aisle card (shopping): a 24 px-radius card per aisle, tinted by aisle
  (table below), 16 × 18 px padding, uppercase 13 px label in ink at 60%.
- List row (shopping): 52 px min height, 28 px circle checkbox, white
  fill with an ink-18% ring; checked = olive fill, white check, name struck
  through in muted. Quantity right aligned in 600 weight, tabular numerals.
- Day toggle (plan): 40 × 24 px switch, olive when on, sand when off; an
  off day shows a dashed 20 px-radius outline with a moon icon and note.
- Plan card: a 20 px-radius tinted row, 6 px padding, holding the recipe's
  photo as a 56 px 18 px-radius thumbnail (signed URL, `object-fit: cover`),
  then the title (two lines at most) over its meta, then the overflow menu.
  A recipe with no photo has no square at all and the title takes the room.
  Photo and text are one link to the recipe; the card does not drag.
- Rearrange sheet: the week as eight rows — seven nights and the Unscheduled
  tray. A night is its label in a 44 px column beside a 48 px slot: the meal
  as a tinted card with a 40 px thumbnail and a single truncated line, a
  blush "Free" pill when the night is empty, or the dashed moon row when it
  is off. The card in hand carries a 2 px ink ring, the slot under the
  pointer a 2 px olive one, and the whole week fits without scrolling.
- Quick-add: 48 px tall blush pill with placeholder text and a 36 px white
  circle plus on the right.

**Color** (lifted from the reference; CSS variables; dark mode follows
the system setting with a manual override in Settings, and its values are
the builder's to derive by keeping hue and dropping lightness, checked for
contrast):

| Token | Light | Use |
|---|---|---|
| bg | #F4EDE8 → #F1E8E3 (top-to-bottom gradient) | page background |
| surface | #FFFFFF | cards that hold lists, nav pill, circle buttons |
| ink | #1E1B18 | primary text, primary button, active tab |
| muted | #8A817A | eyebrow labels, secondary text |
| olive | #8B9B6C | checked, on-state, secondary action, app icon |
| olive-ink | #5F6B44 | ingredient quantities, links on hover |
| sand | #E3D9D0 | off-state switch, hairlines |
| blush | #F2DCD1 | quick-add field, "on this list" card, source-link chip |
| card-lavender | #C9CCF2 | recipe card tint 1 (circle #B4B8EA) |
| card-yellow | #F1E284 | recipe card tint 2 (circle #E6D66A) |
| card-sage | #C6DED6 | recipe card tint 3 (circle #AFCFC4) |
| card-blush | #F2DCD1 | recipe card tint 4 (circle #EACBBC) |
| card-lilac | #B7B9E8 | recipe card tint 5 (circle #A3A6DF) |
| card-coral | #E2977F | recipe card tint 6 (circle #D5866D) |
| warn | #B9541B | "optional" badge text (dashed #E4B79E outline) |
| danger | #B3261E | delete, destructive confirms, invalid form fields (`aria-invalid` ring) |

Text on every card tint is `ink` at 100% for titles and 70% for meta; the
builder verifies 4.5:1 for body text on each tint (coral and lilac are the
tight ones; if they fail, darken the ink on those two cards only).

Aisle tints for the shopping list (lighter than the recipe tints so rows
stay readable; an aisle the user adds gets `surface` until they pick one
in Settings):

| Aisle | Tint | Cue |
|---|---|---|
| Produce | #D5E6CF | leaf green |
| Meat & Seafood | #F5D4CA | rosy |
| Dairy & Eggs | #F8EDC2 | cream |
| Bakery | #EEDFC4 | wheat |
| Deli | #F6DCC6 | peach |
| Frozen | #D6DEF4 | icy blue |
| Pantry | #ECE3D4 | sand |
| Canned | #E0DDF0 | lilac |
| Spices | #F0CFC0 | terracotta |
| Beverages | #CFE5E3 | aqua |
| Household | #E3E4EC | grey-blue |
| Other | #FFFFFF | surface |

The tint lives on the aisle, not the store: Produce is the same green at
Winco and Costco.

**Type**: Outfit (self-hosted via `@fontsource/outfit`, weights
400/500/600/700), fallback `'Avenir Next', 'Segoe UI', system-ui,
sans-serif`. Scale from the mockups: eyebrow 13 px 500 muted; page heading
30 px 400 with the key phrase at 700, line-height 1.15, letter-spacing
−0.3 px; card title 16–17 px 600; body and rows 15–17 px; meta 12 px;
section labels 13 px 600 uppercase with 0.6 px tracking; cook-mode steps
22 px. Form fields (every input, textarea and native select) are 16 px, the
`--text-input: 1rem` token: iOS zooms the page on focusing a field under
16 px and does not zoom back out (#78). Numbers in lists use
`font-variant-numeric: tabular-nums`.

**Spacing and touch**: 4 px grid. Minimum tap target 48 × 48 px on every
control a thumb hits in the store (checkbox rows, tab bar, steppers, day
toggles; the 28 px checkbox circle sits inside a full-width 52 px row).
24 px side gutters on phones, 32 px on desktop; 20 px between page
sections; 12 px between cards in a grid, 8 px between plan rows. Cards
have 24 px radius and no border; only the nav pill and circle buttons
carry a shadow (0 8px 24px rgba(30,27,24,0.10) and a 1 px hairline
shadow respectively).

**States** (every list screen implements all four):
- Empty: an icon, one sentence, one primary action ("No recipes yet. Import
  one from a link or add it by hand.").
- Loading: skeleton rows matching the real row height; never a spinner over
  a blank page.
- Error: inline banner with retry; toast for background failures.
- Offline: a thin banner "Offline. Changes will sync when you're back."
  when `navigator.onLine` is false; check-offs still work optimistically.

**Undo**: destructive or easy-to-fat-finger actions (check off, skip,
delete item, remove recipe from plan, archive recipe) show a 5-second toast
with Undo instead of a confirm dialog. Only "Delete our version" and "Delete
store" use a confirm dialog.

**Badges** on list rows: "optional" (warn outline), "check pantry" with a
pantry icon (muted), "edited" (blush fill, olive-ink text) on library rows that have a
variant, "auto" dotted outline on unconfirmed diet tags.

**PWA identity**: name "Basketful". Icon: a white outlined basket on an
olive #8B9B6C rounded square (drawn on the canvas's "App icon" artboard;
export it at 512 and 192 px). Theme color = olive, background color =
#F4EDE8. `display: standalone`, portrait orientation not locked.

**Name**: Basketful, chosen by the owner from Larder, Mise, Weeknight,
Provisions, Supper Club, Basketful, Menu Board, and Simmer. Domain
availability has not been checked.

Nothing is open in this section.

---

## 13. Future: paying for itself (LATER, do not build)

> **Update (#146):** the plan half of option 2 is built: `households.plan`,
> the free-tier limits, and the Plan screen, per
> `docs/specs/146-plan-tiers.md`. Its limits replace the feature list below.
> Stripe is the next issue. Everything else in this section is still not to
> be built.

Recorded so the public release can pick it up without redesign. Nothing
here is in scope for phases 0–3, and nothing in phases 0–3 should make it
harder.

**What the numbers look like.** Banner ads pay per thousand page views.
A utility app opened a few times a week produces few of them; assume 20
page views per weekly user and about $3 per thousand for food-adjacent
display inventory in the US. That is roughly $0.25 per weekly user per
month:

| Weekly users | Ad revenue / month | Meaning |
|---|---|---|
| 100 | ~$25 | below AdSense's $100 payout threshold |
| 500 | ~$130 | covers Supabase Pro + Netlify Pro, which are needed by then |
| 2,000 | ~$500 | a few hundred dollars of profit |
| 5,000 | ~$1,300 | side income |
| 25,000 | ~$6,500 | a modest salary |

Discounts to apply: ad blockers remove a share of impressions; AdSense is
known to reject pages behind a login, and this app has no public content
for its crawler; a bottom banner collides with the floating pill nav
(section 12), so one of them moves; free tiers end well before these
numbers.

**Preferred order if the app goes public**

1. **Affiliate grocery links** from the shopping list (Instacart, Amazon
   Fresh, Walmart). The list is a purchase-intent page, the best possible
   affiliate placement, and it needs no approval process and no visual
   change beyond a small "order these" action on the store tab. Requires a
   `stores.affiliate_kind` column and a mapping from `plan_items` to the
   partner's search URL; nothing else.
2. **A cheap premium tier** ($2–3 / month via Stripe Checkout, no card
   data touches the app). Gate things weekly planners want and casual
   users don't: per-user recipe versions (already in the schema as
   `scope='user'`), a third store, cook mode, photo-to-text import. At
   1,000 weekly users a 5% conversion earns about what ads would, with no
   banner and no ad-network dependency. Needs `households.plan`
   (`'free'|'premium'`), a Stripe webhook function, and RLS or UI checks on
   the gated features.
3. **Banner ads** last, and only if the first two are in place and traffic
   is past a few thousand weekly users. If used: a single anchor unit on
   the library and detail pages only, never on the shopping screen (that
   is the one place a mis-tap costs the user something), and the nav pill
   lifts above it.

**Architecture already in place for this**: household-scoped data with a
`household_members` table (invites become a row insert), user-scoped
recipe versions, an `edit_scope` setting, and no per-user pricing
assumptions anywhere. The only additions are the columns named above.

### Duplicate recipes across households

Raised by the owner: if a hundred households import the same link, that is
a hundred copies of one recipe in the database. Real, and worth deciding
at public launch, but the measurements say it is not primarily a storage
problem.

**What one copy costs**

| Per copy | Size |
|---|---|
| `recipes` row without the snapshot | under 1 KB |
| `import_snapshot` (raw JSON-LD) | 3–15 KB; often carries nutrition, ratings, video objects |
| original version plus roughly 12 ingredient rows | 2–4 KB |
| the image (1600 px longest edge, JPEG 0.82) | **200–450 KB** |

The image is 20 to 50 times everything else combined, so any work that
does not start with images is rounding error: a hundred copies of one
recipe is about 30 MB of image bytes against 1.5 MB of rows. Overlap is
long-tailed too — a handful of recipes get imported by everyone and the
rest by one household each — so expect a duplicate rate around 15–35% at
a few thousand households, not 99%. Storage is charged at cents per
GB-month, which puts the whole duplicate bill near a dollar a month at
the 5,000-weekly-user line above.

**Why the obvious fix is not cheap.** `recipes` mixes identity and content
with per-household state: `is_favorite`, `is_archived`, `rating`,
`cooked_count`, `last_cooked_at`, `tint`. `recipe_tags` is keyed on
`recipe_id` alone, so one shared row would collide two households' user
tags and suppressions, and `recipe_view_prefs` hangs off `recipe_id` as
well. Sharing the row means splitting all of that out first. Migration
0019 already built the shape a shared layer would take, though:
`household_id is null` means global, readable by every signed-in user,
writable by nobody through RLS, and `add_curated_recipe` copies one into a
household as a normal recipe.

**The options, cheapest first**

1. **Reuse the image object when its source URL is already copied.** Not
   content hashing: the canvas JPEG encode is not byte-identical across
   browsers and versions, so hashes would miss most real matches. Key on
   the normalized `image_source_url` instead and point the second
   household at the object the first already uploaded. Needs a shared
   storage prefix with its own RLS, readable by any authenticated user
   (`storage_path_household` returns null for a non-uuid first segment, so
   today's policies deny it), and refcounting so one household removing a
   photo does not blank another household's card. Applies only to bytes
   fetched from a public page (MUST): camera photos from 4.4a stay under
   `<household_id>/` and are never shared. Saves the bytes, the
   `fetch-image` invocation, and the outbound fetch.
2. **Share `import_snapshot`** through its own table keyed by normalized
   source URL and content hash, referenced from `recipes`. The snapshot is
   never displayed, only re-parsed (4.4), so there is no read path to get
   wrong. Small migration, removes the largest row cost.
3. **A shared canonical recipe layer**: global `recipes` rows holding the
   content, household rows referencing them, copy-on-write on the first
   household edit. Only worth building for the reasons that are not
   storage — one parser fix improves every household's copy, importing a
   known URL becomes instant with no outbound fetch, and curated content
   gets a supply. Four things to settle before it is designed:
   - **Re-import ownership.** If A re-imports a page the site has changed,
     B's recipe must not change underneath them. That needs content
     versioning, not a mutable shared row.
   - **Trust.** A's scrape becomes B's content, so one bad parse or a
     deliberately poisoned page propagates. A shared row needs a
     provenance and moderation story that a private copy does not.
   - **Tags.** Auto tags could be shared; user tags and suppressions
     cannot. `recipe_tags` splits.
   - **Export.** 4.10 must still produce a complete standalone backup, so
     export resolves every reference instead of emitting a pointer.

**Decision**: nothing before the public release, and nothing in the phases
already planned that makes any of it harder — copy-on-import does not, as
migration 0019 shows. Options 1 and 2 are independent of the rest of section 13 and can
land whenever there is a user base to justify them. Option 3 is a cache
with copy-on-write, never the source of truth, and is not designed until
the four questions above are answered.

---

## 14. Admin portal

Everything in this section is done by hand today, which is the reason to
build it. Approving an account means editing `approved_at` in the Supabase
Table Editor, as section 5 says. Putting a recipe into a household means
writing a migration by hand, as
`supabase/migrations/2026-09-19-mediterranean-chicken-quinoa-bowl.sql` did.
Both need a laptop, the dashboard, and neither leaves a trace.

Not a general multi-tenant admin console. One person operates it, the surface
stays small, and every action it takes is one a migration or a dashboard edit
already does.

**Who is an admin.** A new `platform_admins` table (`user_id` primary key),
seeded with the owner in its migration. `household_members.role` is not it and
must not become it: a household owner gaining reach into other households is
exactly what this has to avoid. The client reads its own row to decide whether
to show the entrance, and that read is cosmetic. Every privileged action is a
`security definer` RPC that raises `42501` unless the caller is in
`platform_admins`, so bypassing the UI achieves nothing. This keeps the
pattern the rest of the app uses, multi-table writes through RPC with RLS
underneath, and keeps the service-role key out of it, which a
Netlify-function design would not.

**Every write is logged.** `admin_audit_log`: actor, action, target household
or user, a `jsonb` detail, timestamp. Written inside the same RPC as the
action so the two cannot diverge. These writes land in other people's data,
and without the log there is no answer to "when did this recipe appear in our
library". Append-only, with no update or delete policy; admins read it in the
portal.

**What it does**

1. **Authorize accounts.** The queue is `account_approvals` rows with
   `approved_at` null, oldest first, with email and sign-up time. Approve sets
   `approved_at`. Revoke clears it, and that account falls back to "Waiting
   for approval" on its next load. Reject deletes the row and the `auth.users`
   record, for a stray Google sign-up that is never going to be a member.
   Section 5's "there is no in-app approval yet" stops being true.
2. **Assign households.** Two gaps in section 5 close here: adding an approved
   user to an **existing** household, which section 5 calls later work, and
   creating a household for someone rather than making them do it. The second
   reuses `seed_household()` so an admin-made household is identical to a
   self-made one. Also change a member's role between owner and member, and
   remove a member, which leaves the household's data alone.
3. **Copy recipes to others.** Two shapes, and the curated machinery of
   migration 0019 is the model for both.
   - **Copy into a household**: the recipe and its ingredients are written
     into a target household as a new recipe with its own original version.
     The copy is theirs to edit and the source is untouched. This is
     `save_recipe_version`'s job with the target household supplied instead of
     the caller's, and it is what the hand-written migration above did.
   - **Promote to curated**: a copy gets `household_id` null and joins the
     global set every household already reaches through the library's
     "Basketful" filter and "Add to our library" (P3-09). Demote reverses it.
     Promote copies rather than moves, so the household that wrote it keeps
     its own.
   Never copy a variant of a locked original, and never copy across without
   naming the source household in the audit log.
4. **See the state of the system.** Counts of households, members, recipes and
   imports this week. When the keep-alive last ran (P0-11), because a paused
   project and a broken refresh look identical from the outside; a one-row
   `system_heartbeat` table the keep-alive writes makes that readable from SQL
   instead of only from the Netlify function log.
   The newest failed import and the unexpected-sign-out reports of P6-01 were
   here and have moved to the later ideas below. Neither is recorded anywhere
   SQL can read, so both cost a new table written on every event, and the
   panel is not worth that until somebody is actually reading them.

**Ideas worth having, in the order I would build them**

- **Notify on sign-up.** A queue nobody looks at is not a queue. One email or
  push when a row appears.
- **Manage the curated set** from here instead of writing seed migrations:
  which recipes are global, add, remove, reorder.
- **Import failures as a list**, which is where the newest-failed-import line
  from item 4 now lives too. Today a site whose format broke is found when
  somebody complains. A list of failures by domain is the input to fixing
  extraction, which is how the WP Recipe Maker quirks in section 6 were found.
  Both versions need the same thing first: somewhere durable to write a
  failure, since `logEvent` only reaches the function log.
- **The unexpected-sign-out reports of P6-01** in the panel, once P6 has landed
  and there is somewhere in Postgres for them to live.
- **View a household read-only**, for "it looks wrong on her account". The one
  feature here that reads private data for a reason other than an action the
  owner asked for, so: read-only, logged, and never a way to write as somebody
  else.
- **Delete a household and its data**, behind a typed confirmation, for a
  household made by mistake. Last, because it is the only irreversible thing
  here.

**Where it lives.** `/admin`, reached from a Settings row that appears only
for an admin. Not a fifth tab: the nav is four tabs by section 12, and this is
not a daily screen.

**Done when** a non-admin authenticated caller is refused by every admin RPC
in a `supabase test db` test, the owner can approve an account and place it in
a household without opening the dashboard, a recipe copied into a household is
editable there and unchanged at its source, and every action has written a row
in `admin_audit_log`.

---

## 15. Public home page

The site has no public face. Everything sits behind `AuthGate`, `/` resolves
to `/recipes`, and a visitor who was sent the link meets a sign-in form with no
explanation of what they are signing in to. Section 13 notes the same absence
from the other end: "this app has no public content for its crawler".

**What it is.** One page at `/`, outside `AuthGate`, saying what Basketful is,
who it is for, and what using it looks like. A signed-in visitor at `/` goes to
`/recipes` instead, so the page is only ever seen by people who are not
members.

**Content, in order**

1. What it is, in a sentence naming the actual job: plan the week's meals, get
   one grocery list split by store, shop from your phone.
2. Three or four things it does, each with a screenshot: import a recipe from a
   URL, plan the week, the merged list grouped by aisle, shopping mode with
   both phones in sync.
3. What it is not: no nutrition, no ads, no social feed, one meal a day.
   Section 1's non-goals read as features on a landing page.
4. Access. Sign-ups are open but every account waits for approval (section 5),
   so the call to action is **request access**, not "sign up free" — otherwise
   the page promises what the next screen takes away. This is the page that
   fills the queue section 14 drains.

**Screenshots of a demo household.** `supabase/seed.sql` seeds one household,
"The Sample Kitchen", with a week of plans and a generated list, built from the
curated recipes that are already global so no new content is invented.

**Local stack only, not a migration.** This started as a migration with no
members, so that nobody could sign into it and RLS would keep every real user
out. But the only thing that reads the demo household is the screenshot script,
which runs on demand against the local stack and commits static images; the
hosted project never touches a demo row. Seeding it there would buy nothing and
leave a permanent set of rows whose only protection is RLS being right forever.
Zero demo rows in production beats zero-readable demo rows in production. It
also dissolves the access problem the member-less design created: in
`seed.sql` the household can have an ordinary local dev member for the script
to sign in as, with no production surface to carve out. `seed.sql` runs on
`supabase db reset` and never on `supabase db push`, so none of it can reach
the hosted project.

A Playwright script then captures the screenshots into `public/screenshots/`,
run on demand rather than in CI. Hand-captured images were the alternative and
they rot: the first redesign leaves the landing page advertising a UI that no
longer exists, and nobody re-shoots them. Generated ones break visibly instead.
A live interactive demo would beat both and is not worth the RLS carve-out it
needs.

**The installed app must not land here.** `manifest.webmanifest` has
`start_url: "/"`. Left alone, every launch of the installed iPhone app opens
the marketing page. `start_url` becomes `/recipes`; `id` stays `/` so the
install keeps its identity rather than registering as a new app; `scope` stays
`/`, which P3-01 needed so iOS does not open non-entry routes in a browser
view. The page is fetched network-first, so a redesign is not stuck behind a
cached app shell.

**Constraints.** Section 12's tokens, type and dark mode; Lucide icons and no
emoji; usable at 390 px and at desktop width; screenshots lazy-loaded and sized
so the page is not a several-megabyte download. No tracking, so no cookie
banner to need consent for.

**Done when** a signed-out visitor at `/` reads what the app is and sees
current screenshots, a signed-in visitor at `/` lands on `/recipes`, the
installed app still opens on the library, and re-running the capture script
after a UI change updates the images.
