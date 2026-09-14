# Basketful

A private meal-planning and grocery-list web app for a household of two.
Keep a library of recipes (typed in or imported from a URL), plan the week
on a calendar, and get one merged grocery list split across Winco and
Costco that you check off on your phone in the store.

- **Spec**: [`PLAN.md`](PLAN.md). Section 8 is the build order.
- **Tasks**: [`docs/TASKS.md`](docs/TASKS.md), in dependency order.
- **Builder notes**: [`CLAUDE.md`](CLAUDE.md).
- **Design**: reference image and screen mockups in
  [`docs/design/`](docs/design/); the editable canvas is at
  https://claude.ai/code/artifact/f5e729c0-181e-46e5-9309-1b50dd53f45e.

## Stack

Vite + React 19 + TypeScript + Tailwind v4 on Netlify (free), Supabase
(free) for Postgres, Google sign-in, row-level security, realtime, and image
storage. Netlify functions fetch recipe pages, copy their images, and keep
the Supabase project awake. Nothing in the plan costs money.

## Setup (owner, once)

1. Create a Supabase project. From Project Settings → API copy the project
   URL, anon key, and service role key.
2. Create a Google OAuth client and connect it to Supabase Auth, following
   the checklist in `PLAN.md` section 8, phase 0. In Supabase, set the Site
   URL to the Netlify URL and add `https://<site>.netlify.app/**` and
   `http://localhost:5173/**` as redirect URLs.
3. Create a Netlify site from this repo. Add these environment variables:

   | Variable | Scope |
   |---|---|
   | `VITE_SUPABASE_URL` | Builds |
   | `VITE_SUPABASE_ANON_KEY` | Builds |
   | `SUPABASE_URL` | Functions |
   | `SUPABASE_SERVICE_ROLE_KEY` | Functions, secret |
   | `VITE_SENTRY_DSN` | Builds, optional |

4. Apply the migrations to the hosted project:

   ```
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```

5. Both household members sign in once with Google on the deployed URL.
   Copy their user ids from Authentication → Users into
   `supabase/migrations/0005_household_members.sql` and push again.
   Until then a signed-in user sees "You're not part of a household yet".
6. Optional: a Sentry project. Copy its DSN into `VITE_SENTRY_DSN` and the
   browser starts grouping errors into issues, tagged with the commit SHA.
   Without one, errors go to the browser console and Netlify function logs
   as one JSON line each, carrying the same release tag. Functions log to
   Netlify either way; secrets are stripped before anything is written.

## Develop

```
npm install
cp .env.example .env      # fill in the four Supabase values; the DSN is optional
npm run dev               # Vite on http://localhost:5173
```

Before every push, all three must pass:

```
npm run lint && npm run typecheck && npm test
```

### Database

Migrations live in `supabase/migrations/` and are the only way the schema
changes. Local development runs the real Supabase stack in Docker:

```
npx supabase start        # first run pulls images, a few minutes
npx supabase db reset     # apply every migration to a fresh local database
npm run test:db           # pgTAP tests in supabase/tests/
npm run db:types          # regenerate src/types/database.ts after a migration
npx supabase stop
```

The seed migration provides the household, stores, tag vocabulary, and a
starter ingredient catalog, so a reset database is ready to use once a
member row exists.

### Signing in locally without Google

```
npx supabase start
npx supabase db reset     # also runs supabase/seed.sql
npm run dev:local         # Vite against the local stack (.env.localdb)
```

The sign-in screen then shows **Sign in as local test user**. It creates an
anonymous session on the local stack, and `supabase/seed.sql` adds that user
to the seeded household. Anonymous sign-in is enabled only in
`supabase/config.toml` for the local stack, the seed file never runs on
`db push`, and the button is compiled out of production builds. `npm run dev`
still uses the hosted project from `.env`.

### Routes worth knowing

- `/_tokens` (dev only): every design token and restyled component from
  `PLAN.md` section 12.
- `/.netlify/functions/keepalive`: scheduled, runs every three days on
  the published deploy. Invoke by hand with `netlify functions:invoke keepalive`.

Playwright smoke tests run against a deploy preview or `npm run dev`.
