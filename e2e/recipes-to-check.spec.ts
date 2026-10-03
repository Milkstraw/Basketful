import { expect, test, type Page } from './fixtures';

// #84: the recipe form says which ingredients no step mentions, and Settings
// lists the saved recipe under Recipes to check. Needs the local stack
// (`npx supabase start`) and `npm run dev:local`, like the other specs here.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('the form notes unmatched ingredients, and Settings lists the saved recipe', async ({
  page,
}, testInfo) => {
  const title = `Smoke Check ${Date.now()}-${testInfo.workerIndex}`;
  await signIn(page);
  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill('1 lb beef\n1 tsp nutmeg\n1 cup sour cream');
  await page.getByLabel('Instructions').fill('Brown the beef.');

  // The note names both and follows an edit to the steps.
  const note = page.getByRole('status');
  await expect(note).toHaveText(
    "2 ingredients aren't in any step: nutmeg, sour cream. Check their names before saving.",
  );
  await page.getByLabel('Instructions').fill('Brown the beef.\nTop with sour cream.');
  await expect(note).toHaveCount(0);
  await page.getByLabel('Instructions').fill('Brown the beef.');
  await expect(note).toBeVisible();

  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  await page.goto('/settings');
  await page.getByRole('button', { name: /Recipes to check/ }).click();
  const list = page.getByRole('list', { name: 'Recipes to check' });
  const entry = list.getByRole('link', { name: new RegExp(title) });
  await expect(entry).toContainText('2 not in any step');
  await entry.click();
  await expect(page).toHaveURL(/\/recipes\/[^/]+\/edit\?version=/);
  await expect(page.getByLabel('Title')).toHaveValue(title);
});
