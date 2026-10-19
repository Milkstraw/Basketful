import { expect, test } from './fixtures';

// #121: the amount box under an ingredient took "1/2" as "12": it saved each
// keystroke as a number, so "1/" was dropped and "1." lost its point. Typed key
// by key, as on the phone. Needs the local stack (`npx supabase start`).
test('type 1/2 into an ingredient amount by hand and the recipe says ½', async ({ page }) => {
  const title = `Pepper Test ${Date.now()}`;

  await page.goto('/recipes');
  const signIn = page.getByRole('button', { name: 'Sign in as local test user' });
  await signIn.click();
  await expect(signIn).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  const ingredients = page.getByRole('textbox', { name: 'Ingredients' });
  await ingredients.fill('black pepper');
  await ingredients.blur();

  const amount = page.getByLabel('Quantity for black pepper');
  await amount.click();
  await amount.pressSequentially('1/2');
  await expect(amount).toHaveValue('1/2');
  await amount.blur();
  await expect(amount).toHaveValue('½');

  await page.getByRole('button', { name: 'Save recipe' }).first().click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('½', { exact: true })).toBeVisible();
});
