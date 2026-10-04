import { expect, test, type Page } from './fixtures';

// #77: servings start at what the recipe makes, and a recipe opened from its
// plan card shows and edits that card's servings. Before the fix an 8-serving
// recipe went on the plan at the household default of 4, and its page showed 4
// whatever the plan said. Needs the local stack (`npx supabase start`).

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** A Sunday far in the future, so no earlier run has planned anything on it. */
function freshWeek() {
  const day = new Date(Date.UTC(2300, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 7 * Math.floor(Math.random() * 100_000));
  return day.toISOString().slice(0, 10);
}

const servingsShown = (page: Page) => page.locator('[aria-live]').filter({ hasText: /^\d+$/ });

test('a recipe is planned at its yield, and its page edits the card it was opened from', async ({
  page,
}) => {
  const title = `Smoke Big Batch Chili ${Date.now()}`;
  const week = freshWeek();
  await signIn(page);

  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('8');
  await page.getByLabel('Ingredients').fill('2 lb ground beef');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  // Opened from the library, it shows what it makes.
  await expect(servingsShown(page)).toHaveText('8');

  // Added from the plan's add screen without opening it: 1x, 8 servings.
  await page.goto(`/plan/${week}/add/1`);
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  const card = page.getByRole('link', { name: new RegExp(title) });
  await expect(card).toContainText('8 servings');

  // Opened from the card: the planned servings and day; a change updates the card.
  await card.click();
  await expect(page.getByText(/^Planned for Mon \d+ · changes update the plan$/)).toBeVisible();
  await expect(servingsShown(page)).toHaveText('8');
  // The plan holds quarter multiples, so one tap on a recipe making 8 lands on 10.
  await page.getByRole('button', { name: 'More servings' }).click();
  await expect(servingsShown(page)).toHaveText('10');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  await expect(page.getByRole('link', { name: new RegExp(title) })).toContainText('10 servings');
});
