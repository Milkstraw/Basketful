import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';

// `npm run shots`: writes the five phone-width images the public home page
// shows (public/screenshots/*.jpg) from the demo household "The Sample
// Kitchen" (supabase/seed.sql). Run it by hand after a UI change; it is not in
// CI, because it needs the local Supabase stack with the seed loaded
// (`npx supabase start`, `npx supabase db reset`) and would rewrite committed
// images on every run. It signs in as the demo household's own dev user, so it
// refuses to run against anything but a local URL, and checks it landed in the
// demo household before it captures a pixel.

const DEMO_EMAIL = 'demo@localhost';
const DEMO_PASSWORD = 'demo-password';
const WEEK = '2026-09-20';
const OUT = 'public/screenshots';

// Same derivation as seed.sql: md5('the-sample-kitchen')::uuid.
const md5Uuid = (text: string) => {
  const h = createHash('md5').update(text).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
const DEMO_HOUSEHOLD = md5Uuid('the-sample-kitchen');

const isLocal = (url: string) => ['localhost', '127.0.0.1'].includes(new URL(url).hostname);

// Not a recipe in the demo household, so the preview never trips the dedupe flow.
const IMPORTED = {
  url: 'https://recipes.example.com/lemon-garlic-shrimp-orzo',
  recipes: [
    {
      confidence: 'high',
      source: 'jsonld',
      title: 'Lemon Garlic Shrimp with Orzo',
      description: null,
      ingredients: [
        '1 lb large shrimp, peeled',
        '1 1/2 cups orzo',
        '4 cloves garlic, minced',
        '1 lemon, zested and juiced',
        '2 tbsp butter',
        '1/4 cup chopped parsley',
      ],
      instructions: [
        { text: 'Cook the orzo in salted water until tender, then drain.' },
        { text: 'Sear the shrimp in butter with the garlic for two minutes a side.' },
        { text: 'Toss everything with the lemon and parsley.' },
      ],
      servings: 4,
      yieldText: '4 servings',
      prepMinutes: 10,
      cookMinutes: 15,
      totalMinutes: 25,
      image: null,
      keywords: [],
      recipeCuisine: ['Mediterranean'],
      recipeCategory: [],
      suitableForDiet: [],
      snapshot: { '@type': 'Recipe', name: 'Lemon Garlic Shrimp with Orzo' },
    },
  ],
};

test('capture the home page screenshots', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  process.loadEnvFile('.env.localdb');
  const supabaseUrl = process.env.VITE_SUPABASE_URL!;
  if (!isLocal(baseURL!) || !isLocal(supabaseUrl)) {
    throw new Error(`Refusing to capture from ${baseURL} / ${supabaseUrl}: local stack only.`);
  }

  // Pre-flight: the demo user exists and belongs to the demo household, and
  // only to it. Fails here rather than photographing an error screen.
  const client = createClient(supabaseUrl, process.env.VITE_SUPABASE_ANON_KEY!);
  const signedIn = await client.auth.signInWithPassword({
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
  });
  if (signedIn.error) {
    throw new Error(
      `Cannot sign in as ${DEMO_EMAIL} (${signedIn.error.message}). Is the local stack up and ` +
        'seeded? `npx supabase start`, then `npx supabase db reset`.',
    );
  }
  const memberships = await client.from('household_members').select('household_id');
  expect(memberships.data?.map((m) => m.household_id)).toEqual([DEMO_HOUSEHOLD]);

  // A fixed clock, so "today" and the week strip read the same on every run.
  await page.clock.setFixedTime(new Date(`${WEEK}T10:00:00`));

  await page.goto('/recipes');
  await page.getByLabel('Email').fill(DEMO_EMAIL);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Weeknight Beef Chili' })).toBeVisible();

  mkdirSync(OUT, { recursive: true });
  async function shoot(name: string) {
    await page.evaluate(() => document.fonts.ready);
    // JPEG at 2x keeps five phone-sized images small; the iPhone's WebKit
    // cannot write webp, and a PNG set would blow the size budget.
    await page.screenshot({
      path: `${OUT}/${name}.jpg`,
      type: 'jpeg',
      quality: 80,
      animations: 'disabled',
      caret: 'hide',
    });
  }

  // 1. Library.
  await page.goto('/recipes');
  await expect(page.getByRole('link', { name: /Weeknight Beef Chili/ })).toBeVisible();
  await shoot('library');

  // 2. Import preview: a mid-flow state, so the function's answer is stubbed.
  await page.route('**/.netlify/functions/import-recipe', (route) =>
    route.fulfill({ json: IMPORTED }),
  );
  await page.goto('/recipes/import');
  await page.getByLabel('Recipe link').fill(IMPORTED.url);
  await page.getByRole('button', { name: 'Get recipe' }).click();
  await expect(page.getByLabel('Title')).toHaveValue(IMPORTED.recipes[0]!.title);
  await shoot('import');

  // 3. The plan week.
  await page.goto(`/plan/${WEEK}`);
  await expect(page.getByText('Dinner out for the birthday')).toBeVisible();
  await shoot('plan');

  // 4. The merged list, grouped by aisle.
  await page.goto(`/plan/${WEEK}/shop`);
  await expect(page.getByText('Paper towels')).toBeVisible();
  await shoot('list');

  // 5. Shopping mode: the same list scrolled to the lower aisles and the manual add.
  await page.getByText('Paper towels').scrollIntoViewIfNeeded();
  await shoot('shopping');
});
