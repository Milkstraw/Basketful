import { expect, test, type Page } from '@playwright/test';

// #97: an item's options sheet on the shopping list used to open with Quantity
// focused, which on a phone raises the keyboard over the aisle and store
// buttons the sheet is mostly for. It now opens focused on itself; Tab (or a
// tap) reaches Quantity. Needs the local stack (`npx supabase start`) and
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
  // goto() that starts while they are in flight.
  await page.waitForLoadState('networkidle');
}

/** A Sunday (default week start) far in the future, unique per run, so the list holds only this test's item. */
function freshWeek(stamp: number) {
  const day = new Date(Date.UTC(2300, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 7 * (stamp % 5000));
  return day.toISOString().slice(0, 10);
}

test('the item sheet on the shopping list opens with no field focused', async ({
  page,
}, testInfo) => {
  const stamp = Date.now() * 10 + testInfo.workerIndex;
  const week = freshWeek(stamp);
  const title = `Smoke Item Sheet ${stamp}`;
  await signIn(page);

  // One recipe calling for an onion, planned into a fresh week, list generated.
  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill('1 onion');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const id = new URL(page.url()).pathname.split('/')[2]!;
  await page.goto(`/recipes/${id}?week=${week}&day=u`);
  await page.getByRole('button', { name: 'Add to Unscheduled' }).click();
  await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  await page.getByRole('button', { name: 'Generate list' }).click();
  await expect(page.getByText('List is ready')).toBeVisible();

  await page.goto(`/plan/${week}/shop`);
  await page.getByRole('button', { name: /^yellow onion options$/i }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();

  // Focus is on the sheet itself: nothing that would raise a keyboard.
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return { tag: el?.tagName, role: el?.getAttribute('role') };
    });
  await expect.poll(focused).toEqual({ tag: 'DIV', role: 'dialog' });

  // Tab still walks into the sheet's fields, Quantity first.
  await page.keyboard.press('Tab');
  await expect(sheet.getByRole('textbox', { name: 'Quantity' })).toBeFocused();
});
