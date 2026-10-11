# Basketful

A private meal-planning and grocery-list web app for a household of two.
Keep a library of recipes (typed in or imported from a URL), plan the week
on a calendar, and get one merged grocery list split across Winco and
Costco that you check off on your phone in the store.

## Where to start

| You want                       | Read                                                              |
| ------------------------------ | ----------------------------------------------------------------- |
| What the app does and why      | [`PLAN.md`](PLAN.md), the product spec                            |
| How work is done here          | [`CLAUDE.md`](CLAUDE.md), the rulebook for people and AI agents   |
| What is being worked on        | [GitHub Issues](https://github.com/Milkstraw/Grocery-List/issues) |
| The spec for a change          | [`docs/specs/`](docs/specs/), one file per larger change          |
| The owner-only admin portal    | [`docs/admin-guide.md`](docs/admin-guide.md)                      |
| Why there is no native iOS app | [`docs/native-ios.md`](docs/native-ios.md)                        |
| The visual design              | `PLAN.md` section 12, and [`docs/design/`](docs/design/)          |
| What shipped before issues     | [`docs/TASKS.md`](docs/TASKS.md), frozen at phase 8               |

The editable design canvas is at
https://claude.ai/code/artifact/f5e729c0-181e-46e5-9309-1b50dd53f45e.

## How it fits together

The app is a React single-page app and installable PWA, served by Netlify.
It talks to Supabase directly: Postgres with row-level security on every
household table, Google sign-in, realtime for the shared shopping list, and
storage for recipe images. Writes that touch more than one table go through
Postgres RPC functions so they are atomic. Four Netlify functions do what the
browser cannot: fetch a recipe page and extract it (`import-recipe`,
`reimport-recipe`), copy its image (`fetch-image`), and keep the free
Supabase project from pausing (`keepalive`). They are the only code that
holds the service-role key. Recipe parsing, ingredient merging, and tagging
are pure modules with no database access, which is where most of the unit
tests are.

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
   | `VITE_VAPID_PUBLIC_KEY` | Builds and Functions, optional |
   | `VAPID_PRIVATE_KEY` | Functions, secret, optional |
   | `VAPID_SUBJECT` | Functions, optional (`mailto:` the owner) |

   The three VAPID variables turn on list notifications (#71). Generate the
   pair once with `npx web-push generate-vapid-keys`. Without them the
   Notifications section stays hidden and the notifier logs `misconfigured`.
   Rotating the pair drops every device's subscription; each one subscribes
   again on its next launch.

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
7. In GitHub, protect `main` (Settings → Branches): require a pull request
   and the `check`, `database`, and `e2e` checks to pass. The local pre-push
   hook only covers machines that ran `npm install`. While there, turn on
   Dependabot security updates (Settings → Code security); routine updates
   are already configured in `.github/dependabot.yml`.

## Develop

Node 22 (`.nvmrc`), and Docker for the local database.

```
npm install               # also points git at .githooks/ (no pushes to main)
cp .env.example .env      # fill in the four Supabase values; the DSN is optional
npm run dev               # Vite on http://localhost:5173, against the hosted project
```

Before every push, all three must pass:

```
npm run lint && npm run typecheck && npm test
```

| Command                    | What it does                                                  |
| -------------------------- | ------------------------------------------------------------- |
| `npm test`                 | Vitest unit and component tests                               |
| `npm run test:db`          | pgTAP tests against the local database                        |
| `npm run test:e2e`         | Playwright as an iPhone 13 in WebKit, against the local stack |
| `scripts/netlify-local.sh` | the app plus the Netlify functions, against the local stack   |
| `npm run format`           | Prettier over the whole repo                                  |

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

The Playwright suite runs against the local stack (`npx supabase start`
first): it reuses `npm run dev:local` if it is running, and otherwise builds
and serves the app itself. Set `BASE_URL` to run it against a deploy preview
instead. It needs WebKit (`npx playwright install webkit`).

## How work flows

In short (the full rules are in [`CLAUDE.md`](CLAUDE.md)):

1. Every change starts as a GitHub Issue with Given/When/Then acceptance
   criteria. Bigger changes get a spec file in `docs/specs/`.
2. The owner approves it by adding the `ready` label. Nothing is built
   without it.
3. One branch per issue, named `<type>/<issue#>-<slug>`. Commits start with
   the issue number.
4. When every criterion is met and the checks pass, a PR goes up against
   `main` using the PR template. Netlify builds a deploy preview.
5. The owner tests on the preview and merges. Merging deploys to production.

## Releases

Every PR with a change a user would notice is its own release. It adds an
entry with the new version and one plain-language line per change to
`src/features/releases/notes.ts`, and bumps `package.json` to match. Users
see the version in Settings and a "What's new" card after each update.
Features bump the minor number, fix-only releases the patch number. The
details are in `CLAUDE.md` under "Release notes".

## Operations

- **Deploys.** Netlify builds `main` to production on every merge, and every
  PR to a deploy preview. Migrations are applied to the hosted project by
  hand with `npx supabase db push`; the app shows a banner when the live
  database is behind the code.
- **Errors.** Sentry when `VITE_SENTRY_DSN` is set, otherwise the browser
  console and the Netlify function logs, each tagged with the commit.
- **Backups.** The free Supabase plan has no automatic backups. Settings →
  Export everything downloads the household's data and images as a zip, and
  Import from export restores it into an empty household. Take one before
  any risky migration.
- **Staying awake.** The free plan pauses a project after a week without
  traffic; the `keepalive` function prevents that.
