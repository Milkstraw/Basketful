import { expect, test } from '@playwright/test';

// Spec 10 smoke: import → library with tags; edit → our version → switcher →
// filter. Needs the local stack (`npx supabase start`) and `npm run dev:local`
// for the test sign-in. The import function's answer is stubbed so the flow
// does not depend on a live recipe site; its extraction has its own tests.
test('import, edit as our version, and filter', async ({ page }) => {
  const stamp = Date.now();
  const title = `Smoke Carnitas Tacos ${stamp}`;
  const url = `https://recipes.example.com/carnitas-${stamp}`;

  await page.route('**/.netlify/functions/import-recipe', (route) =>
    route.fulfill({
      json: {
        url,
        recipes: [
          {
            confidence: 'high',
            source: 'jsonld',
            title,
            description: null,
            ingredients: ['2 lb pork shoulder', '8 corn tortillas', '1 lime'],
            instructions: [{ text: 'Braise the pork.' }, { text: 'Fill the tortillas.' }],
            servings: 4,
            yieldText: '4 servings',
            prepMinutes: 15,
            cookMinutes: 120,
            totalMinutes: 135,
            image: null,
            keywords: [],
            recipeCuisine: ['Mexican'],
            recipeCategory: [],
            suitableForDiet: [],
            snapshot: { '@type': 'Recipe', name: title },
          },
        ],
      },
    }),
  );

  await page.goto('/recipes');
  const signIn = page.getByRole('button', { name: 'Sign in as local test user' });
  await signIn.click();
  await expect(signIn).toBeHidden();
  // Sign-in restores the route it was asked from (/recipes) once; wait for it
  // so a later goto() is not pulled back to the library.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // And let the library's first fetches finish: WebKit can fail or stall a
  // goto() that starts while they are in flight ("internal error", or a load
  // that never fires), which CI hit on the step straight after sign-in.
  await page.waitForLoadState('networkidle');

  // Import and save.
  await page.goto('/recipes/import');
  await page.getByLabel('Recipe link').fill(url);
  await page.getByRole('button', { name: 'Get recipe' }).click();
  await expect(page.getByLabel('Title')).toHaveValue(title);
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  // In the library with its tags.
  await page.goto('/recipes');
  const card = page.getByRole('link', { name: new RegExp(title) });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Mexican');

  // Edit → save as our version → switcher shows both.
  await card.click();
  await page.getByRole('link', { name: 'Edit original' }).click();
  await page.getByLabel('Title').fill(`${title} (ours)`);
  await page.getByRole('button', { name: 'Save as our version' }).click();
  const switcher = page.getByRole('radiogroup', { name: 'Version' });
  await expect(switcher.getByRole('radio', { name: 'Original' })).toBeVisible();
  await expect(switcher.getByRole('radio', { name: 'Our version' })).toBeChecked();

  // Filter by tag finds it.
  await page.goto('/recipes');
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByRole('button', { name: 'Mexican', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/cuisine=mexican/);
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
});

// Spec 4.5a: a known recipe onto a night in three taps, no scrolling.
test('add a recipe to a day from the plan', async ({ page }) => {
  const title = `Smoke Add-To-Day ${Date.now()}`;
  await page.goto('/recipes');
  const signIn = page.getByRole('button', { name: 'Sign in as local test user' });
  await signIn.click();
  await expect(signIn).toBeHidden();
  // Sign-in restores the route it was asked from (/recipes) once; wait for it
  // so a later goto() is not pulled back to the library.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // And let the library's first fetches finish: WebKit can fail or stall a
  // goto() that starts while they are in flight ("internal error", or a load
  // that never fires), which CI hit on the step straight after sign-in.
  await page.waitForLoadState('networkidle');

  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill('1 onion');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await page.goto('/plan');
  await page
    .getByRole('button', { name: /^Add a recipe to / })
    .first()
    .click();
  await expect(page).toHaveURL(/\/plan\/\d{4}-\d{2}-\d{2}\/add\/[0-6]$/);
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await expect(page).toHaveURL(/\/plan\/\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByText(title)).toBeVisible();
});
