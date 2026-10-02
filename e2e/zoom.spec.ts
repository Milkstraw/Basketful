import { expect, test, type Locator, type Page } from '@playwright/test';

// #78: iOS zooms the page on focusing any field whose text is under 16 px and
// never zooms back out. WebKit here is not iOS and may not zoom on its own, so
// each field is held to the cause as well as the symptom: its computed text
// size is at least 16 px, and focusing it leaves the page at scale 1. Needs
// the local stack (`npx supabase start`) and `npm run dev:local`.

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

/** Text fields only: a checkbox or a hidden file input brings up no keyboard. */
const FIELDS =
  'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]):visible, textarea:visible, select:visible';

async function expectNoZoomOnFocus(page: Page, scope: Locator, atLeast = 1) {
  const fields = scope.locator(FIELDS);
  const count = await fields.count();
  expect(count).toBeGreaterThanOrEqual(atLeast);
  for (let i = 0; i < count; i++) {
    const field = fields.nth(i);
    await field.focus();
    const label = await field.evaluate(
      (el) => el.getAttribute('aria-label') || el.id || el.outerHTML.slice(0, 60),
    );
    const size = await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size, `font size of ${label}`).toBeGreaterThanOrEqual(16);
    expect(
      await page.evaluate(() => window.visualViewport?.scale ?? 1),
      `scale after ${label}`,
    ).toBe(1);
    await field.blur();
  }
}

test('focusing a field on the recipe form does not zoom', async ({ page }) => {
  await signIn(page);
  await page.goto('/recipes/new');
  await expect(page.getByLabel('Title')).toBeVisible();
  await expectNoZoomOnFocus(page, page.locator('main'), 4);
});

test('focusing the library search does not zoom', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toBeVisible();
  await expectNoZoomOnFocus(page, page.locator('main'));
});

test('focusing quick-add on the shopping list does not zoom', async ({ page }) => {
  await signIn(page);
  await page.goto('/shop');
  const quickAdd = page.getByRole('textbox', { name: /^Add something to / });
  await expect(quickAdd).toBeVisible();
  await expectNoZoomOnFocus(page, page.locator('main'));
});

test('focusing a field in Settings, aisle picker included, does not zoom', async ({
  page,
}, testInfo) => {
  await signIn(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: /Ingredient catalog/ }).click();
  await expect(page.getByRole('textbox', { name: 'New ingredient name' })).toBeVisible();
  await expectNoZoomOnFocus(page, page.locator('main'));

  // The item sheet holds the native aisle and store selects.
  const name = `zoomcheck${Date.now()}w${testInfo.workerIndex}`;
  const newIngredient = page.getByRole('textbox', { name: 'New ingredient name' });
  await newIngredient.fill(name);
  await newIngredient.press('Enter');
  await page.getByRole('button', { name: `Edit ${name}` }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.locator('select').first()).toBeVisible();
  await expectNoZoomOnFocus(page, sheet, 3);
});

test('the page turns off double-tap zoom and caps the viewport scale', async ({ page }) => {
  await signIn(page);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)).toBe(
    'manipulation',
  );
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /maximum-scale=1/);
});
