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

Vite + React + TypeScript + Tailwind on Netlify (free), Supabase (free) for
Postgres, Google sign-in, row-level security, realtime, and image storage.
Two Netlify functions fetch recipe pages and copy their images. Nothing in
the plan costs money.

## Setup (owner, once)

1. Create a Supabase project. Apply `supabase/migrations/` with the
   Supabase CLI. Invite both household emails from Authentication → Users.
2. Create a Google OAuth client and connect it to Supabase Auth, following
   the checklist in `PLAN.md` section 8, phase 0.
3. Create a Netlify site from this repo. Set `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY` in the build environment; set `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_JWT_SECRET` in the functions
   environment.
4. Optional: a Sentry project and its DSN in both environments.

## Develop

```
npm install
npm run dev        # Vite on http://localhost:5173
npm run lint && npm run typecheck && npm test
```

Playwright smoke tests run against a deploy preview or `npm run dev`.
