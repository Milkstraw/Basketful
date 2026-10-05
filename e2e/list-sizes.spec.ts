import { expect, test, type Page } from './fixtures';

// #83: the grocery list treats "4 medium carrots" and "2 carrots" as one item,
// and "1 small bunch cilantro" as a bunch, while each recipe keeps the words it
// was written with. Needs the local stack (`npx supabase start`), like shopping.spec.ts.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** A Sunday far in the future, drawn from 100 000 of them, so no earlier run made its plan. */
function freshWeek() {
  const day = new Date(Date.UTC(2500, 0, 1));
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

test('sizes and packaging merge on the list and stay on the recipe', async ({ page }) => {
  const week = freshWeek();
  const stamp = Date.now();
  const first = `Size Soup ${stamp}`;
  const second = `Size Salad ${stamp}`;
  await signIn(page);

  const firstId = await newRecipe(page, first, '4 medium carrots\n1 small bunch cilantro');
  // The recipe says what it was written with.
  await expect(page.getByText('medium carrot', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('small bunch cilantro')).toBeVisible();
  const secondId = await newRecipe(page, second, '2 carrots\n1 bunch cilantro');

  for (const id of [firstId, secondId]) {
    await page.goto(`/recipes/${id}?week=${week}&day=u`);
    await page.getByRole('button', { name: 'Add to Unscheduled' }).click();
    await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  }
  await page.getByRole('button', { name: 'Generate list' }).click();
  await expect(page.getByText('List is ready')).toBeVisible();

  await page.goto(`/plan/${week}/shop`);
  // One carrot row, not a "medium carrot" and a "carrot".
  await expect(page.getByRole('link', { name: 'Recipes using carrot' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Recipes using medium carrot' })).toHaveCount(0);
  // Cilantro in bunches, from the packaged line and the one with a unit.
  await expect(page.getByText('2 bunches')).toBeVisible();

  // The sources page shows each line as the recipe wrote it.
  await page.getByRole('link', { name: 'Recipes using carrot' }).click();
  await expect(page.getByRole('heading', { name: 'carrot — 6' })).toBeVisible();
  await expect(page.getByText('“4 medium carrots”')).toBeVisible();
  await expect(page.getByText('“2 carrots”')).toBeVisible();
});
