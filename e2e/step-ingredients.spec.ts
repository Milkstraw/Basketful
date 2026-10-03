import { expect, test, type Page } from './fixtures';

// #74: each step lists the ingredients it uses, with the amount at the first
// use, on the recipe page and in Cook mode; what no step uses shows as "Also
// needed". Needs the local stack (`npx supabase start`) and `npm run dev:local`,
// like the other specs here.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('steps list their ingredients on the recipe page and in Cook mode', async ({
  page,
}, testInfo) => {
  const title = `Smoke Step Ingredients ${Date.now()}-${testInfo.workerIndex}`;
  await signIn(page);
  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill('2 cloves garlic\n4 tbsp soy sauce\n1 tsp nutmeg');
  await page
    .getByLabel('Instructions')
    .fill('Preheat the oven to 400°F.\nWhisk together the garlic and soy sauce.');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  // The recipe page: the second step lists both, the first lists nothing, and
  // the nutmeg no step uses is after the last step.
  const lists = page.getByRole('list', { name: 'Ingredients for this step' });
  await expect(lists).toHaveCount(1);
  await expect(lists.getByRole('listitem')).toHaveText(['2 cloves garlic', '4 tbsp soy sauce']);
  await expect(page.getByText('Also needed:').locator('..')).toHaveText(
    'Also needed: 1 tsp nutmeg',
  );

  // Cook mode: step 1 has no list; step 2 has the same one, and the last step
  // carries the Also needed line.
  await page.getByRole('link', { name: 'Cook mode' }).click();
  await expect(page.getByText('Step 1 of 2')).toBeVisible();
  await expect(lists).toHaveCount(0);
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.getByText('Step 2 of 2')).toBeVisible();
  await expect(lists.getByRole('listitem')).toHaveText(['2 cloves garlic', '4 tbsp soy sauce']);
  await expect(page.getByText('Also needed:').locator('..')).toHaveText(
    'Also needed: 1 tsp nutmeg',
  );
});
