import { expect, test, type Page } from './fixtures';

// #76: "1 cup milk" and "8 oz milk" are one row of fluid ounces, not "1 cup + 8 oz",
// while the sources page keeps each line as the recipe wrote it. Needs the local stack
// (`npx supabase start`), like shopping.spec.ts; its household's milk is a liquid (0035).

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** A Sunday far in the future, drawn from 100 000 of them, so no earlier run made its plan. */
function freshWeek() {
  const day = new Date(Date.UTC(2700, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 7 * Math.floor(Math.random() * 100_000));
  return day.toISOString().slice(0, 10);
}

const recipeId = (page: Page) => new URL(page.url()).pathname.split('/')[2]!;

async function newRecipe(page: Page, title: string, ingredients: string) {
  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill(ingredients);
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  return recipeId(page);
}

test('a liquid in cups and in oz is one row of fluid ounces', async ({ page }) => {
  const week = freshWeek();
  const stamp = Date.now();
  await signIn(page);

  const cupId = await newRecipe(page, `Liquid Cup ${stamp}`, '1 cup milk');
  const ozId = await newRecipe(page, `Liquid Oz ${stamp}`, '8 oz milk');
  for (const id of [cupId, ozId]) {
    await page.goto(`/recipes/${id}?week=${week}&day=u`);
    await page.getByRole('button', { name: 'Add to Unscheduled' }).click();
    await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  }
  await page.getByRole('button', { name: 'Generate list' }).click();
  await expect(page.getByText('List is ready')).toBeVisible();

  await page.goto(`/plan/${week}/shop`);
  // One milk row, in fl oz: not "1 cup + 8 oz".
  await expect(page.getByRole('link', { name: 'Recipes using milk' })).toHaveCount(1);
  await expect(page.getByText('16 fl oz', { exact: true })).toBeVisible();
  await expect(page.getByText('1 cup + 8 oz')).toHaveCount(0);

  // The sources page: the total in fl oz, each line as the recipe wrote it.
  await page.getByRole('link', { name: 'Recipes using milk' }).click();
  await expect(page.getByRole('heading', { name: 'milk — 16 fl oz' })).toBeVisible();
  await expect(page.getByText('“1 cup milk”')).toBeVisible();
  await expect(page.getByText('“8 oz milk”')).toBeVisible();
});
