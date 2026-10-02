import { expect, test, type Page } from '@playwright/test';

// #80: leaving Cook mode with its exit button used to push a second copy of
// the recipe, so the recipe's Back reopened Cook mode instead of returning to
// the library. Needs the local stack (`npx supabase start`) and
// `npm run dev:local`, like the other specs here.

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

/**
 * A fresh recipe, then the library and the recipe as two history entries, so
 * the history is library → recipe. Loaded by URL rather than by searching the
 * library, whose results re-render under a click.
 */
async function openFromLibrary(page: Page, title: string) {
  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill('1 onion');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const recipe = new URL(page.url()).pathname;

  await page.goto('/recipes');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto(recipe);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

async function cookAndExit(page: Page) {
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await expect(page).toHaveURL(/\/recipes\/[^/]+\/cook\?/);
  await page.getByRole('button', { name: 'Exit cook mode' }).click();
  await expect(page).toHaveURL(/\/recipes\/[^/?]+(\?|$)/);
  await expect(page).not.toHaveURL(/\/cook/);
}

test('recipe → Cook mode → exit → Back lands on the library', async ({ page }, testInfo) => {
  const title = `Smoke Cook Back ${Date.now()}-${testInfo.workerIndex}`;
  await signIn(page);
  await openFromLibrary(page, title);
  await cookAndExit(page);

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/recipes(\?|$)/);
  // The library lists the recipe as a card (an h2); its own page's h1 is gone.
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeHidden();

  // Back again goes further back, never into Cook mode.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/cook/);
});

test('the back gesture after leaving Cook mode lands on the library too', async ({
  page,
}, testInfo) => {
  const title = `Smoke Cook Gesture ${Date.now()}-${testInfo.workerIndex}`;
  await signIn(page);
  await openFromLibrary(page, title);
  await cookAndExit(page);

  await page.goBack();
  await expect(page).toHaveURL(/\/recipes(\?|$)/);
  await page.goBack();
  await expect(page).not.toHaveURL(/\/cook/);
});
