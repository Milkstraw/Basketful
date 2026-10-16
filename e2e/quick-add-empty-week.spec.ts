import { expect, test, type Page } from './fixtures';

// #79: quick-add on a week with no plan row used to fail every time ("Could not
// add that item. Try again."), because the item had no plan to hang off. Needs
// the local stack (`npx supabase start`), like shopping.spec.ts.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/**
 * A Sunday far in the future, drawn from 100 000 of them, so no earlier run
 * against the same local database has made its plan.
 */
function freshWeek() {
  const day = new Date(Date.UTC(2300, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 7 * Math.floor(Math.random() * 100_000));
  return day.toISOString().slice(0, 10);
}

test('quick-add on a week nothing has been planned for', async ({ page }) => {
  const week = freshWeek();
  await signIn(page);

  await page.goto(`/plan/${week}/shop`);
  const box = page.getByLabel(/^Add something to /);
  await expect(box).toBeVisible();
  await box.fill('milk');
  await page.getByRole('button', { name: 'Add item' }).click();

  // The item is on the list, sentence-cased (#73), and counted; nothing says it failed.
  await expect(page.getByText('Milk', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 thing to buy');
  await expect(page.getByText('Could not add that item. Try again.')).toBeHidden();

  // And a second item goes straight in: the week has a plan now.
  await box.fill('eggs');
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByText('Eggs', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 things to buy');

  // The week now exists on the Plan tab: seven days, no recipes.
  await page.goto(`/plan/${week}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('0 dinners planned');
  await expect(page.getByRole('list', { name: 'Days' }).getByRole('listitem')).toHaveCount(7);
});
