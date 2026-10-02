import { expect, test, type Page } from '@playwright/test';

// Spec 10 smoke: two onion recipes → "yellow onion — 2" with a link icon →
// sources page → recipe detail with / without the source icon; a check
// survives reload and reaches a second phone within 2 s. Needs the local stack
// (`npx supabase start`) and `npm run dev:local`, like recipes.spec.ts.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  // Sign-in restores the route it was asked from (/recipes) once; wait for it
  // so a later goto() is not pulled back to the library.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // And let the library's first fetches finish: WebKit can fail or stall a
  // goto() that starts while they are in flight ("internal error", or a load
  // that never fires), which CI hit on the step straight after sign-in.
  await page.waitForLoadState('networkidle');
}

/** A Sunday (default week start) far in the future, unique per run, so earlier runs' plans don't add onions. */
function freshWeek(stamp: number) {
  const day = new Date(Date.UTC(2200, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 7 * (stamp % 5000));
  return day.toISOString().slice(0, 10);
}

const recipeId = (page: Page) => new URL(page.url()).pathname.split('/')[2]!;

test('two onion recipes share one row, sources, and a synced check', async ({
  page,
  browser,
}, testInfo) => {
  // Worker index keeps parallel runs that start in the same millisecond apart.
  const stamp = Date.now() * 10 + testInfo.workerIndex;
  const week = freshWeek(stamp);
  const imported = `Smoke Onion Soup ${stamp}`;
  const manual = `Smoke Onion Rings ${stamp}`;
  const url = `https://recipes.example.com/onion-soup-${stamp}`;

  await page.route('**/.netlify/functions/import-recipe', (route) =>
    route.fulfill({
      json: {
        url,
        recipes: [
          {
            confidence: 'high',
            source: 'jsonld',
            title: imported,
            description: null,
            ingredients: ['1 onion', '4 cups beef broth'],
            instructions: [{ text: 'Simmer.' }],
            servings: 4,
            yieldText: '4 servings',
            prepMinutes: 10,
            cookMinutes: 60,
            totalMinutes: 70,
            image: null,
            keywords: [],
            recipeCuisine: [],
            recipeCategory: [],
            suitableForDiet: [],
            snapshot: { '@type': 'Recipe', name: imported },
          },
        ],
      },
    }),
  );

  await signIn(page);

  // One imported recipe, one by hand, each calling for one onion.
  await page.goto('/recipes/import');
  await page.getByLabel('Recipe link').fill(url);
  await page.getByRole('button', { name: 'Get recipe' }).click();
  await expect(page.getByLabel('Title')).toHaveValue(imported);
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: imported })).toBeVisible();
  const importedId = recipeId(page);

  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(manual);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill('1 onion\n1 cup flour');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: manual })).toBeVisible();
  const manualId = recipeId(page);

  // Both into a fresh week, then generate.
  for (const id of [importedId, manualId]) {
    await page.goto(`/recipes/${id}?week=${week}&day=u`);
    await page.getByRole('button', { name: 'Add to Unscheduled' }).click();
    await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  }
  await page.getByRole('button', { name: 'Generate list' }).click();
  await expect(page.getByText('List is ready')).toBeVisible();

  // One onion row with a link icon, amount 2.
  const shop = `/plan/${week}/shop`;
  await page.goto(shop);
  const sources = page.getByRole('link', { name: 'Recipes using yellow onion' });
  await expect(sources).toHaveCount(1);
  await sources.click();
  await expect(page.getByRole('heading', { name: 'yellow onion — 2' })).toBeVisible();
  await expect(page.getByText('Needed by 2 recipes this week')).toBeVisible();

  // Imported recipe: source icon, opens in a new tab.
  await page.getByRole('link', { name: `Open ${imported}` }).click();
  await expect(page.getByRole('heading', { name: imported })).toBeVisible();
  const original = page.getByRole('link', { name: /Open the original page/ });
  await expect(original).toHaveAttribute('href', url);
  await expect(original).toHaveAttribute('target', '_blank');

  // Manual recipe: no source icon.
  await page.goBack();
  await page.getByRole('link', { name: `Open ${manual}` }).click();
  await expect(page.getByRole('heading', { name: manual })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open the original page/ })).toHaveCount(0);

  // Second phone: same household, subscribed before the check.
  const other = await browser.newContext(testInfo.project.use);
  const phone = await other.newPage();
  await signIn(phone);
  const subscribed = new Promise<void>((resolve) =>
    phone.on('websocket', (ws) =>
      ws.on('framereceived', ({ payload }) => {
        if (String(payload).includes('Subscribed to PostgreSQL')) resolve();
      }),
    ),
  );
  await phone.goto(shop);
  await subscribed;
  const phoneBox = phone.getByRole('checkbox', { name: 'Mark yellow onion bought' });
  await expect(phoneBox).not.toBeChecked();

  await page.goto(shop);
  const box = page.getByRole('checkbox', { name: 'Mark yellow onion bought' });
  await box.click();
  await expect(box).toBeChecked();
  await expect(phoneBox).toBeChecked({ timeout: 2000 });

  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Mark yellow onion bought' })).toBeChecked();
  await other.close();
});
