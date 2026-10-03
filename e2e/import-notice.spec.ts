import { expect, test, type Page } from './fixtures';

// #100: on a wide screen, the "Add by hand" button in the import error box
// stretched across the box with its label centred, in the box's own white, so
// it read as stray text. Measured at desktop and phone widths. Needs the local
// stack (`npx supabase start`); the import function's answer is stubbed.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  // Sign-in restores the route it was asked from (/recipes) once; wait for it
  // so a later goto() is not pulled back to the library.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

async function expectAddByHandLooksLikeAButton(page: Page) {
  // The site refused the request: the function answers 502 with its 403.
  await page.route('**/.netlify/functions/import-recipe', (route) =>
    route.fulfill({ status: 502, json: { error: 'http_error', status: 403 } }),
  );
  await signIn(page);
  await page.goto('/recipes/import');
  await page.getByLabel('Recipe link').fill('https://recipes.example.com/refused');
  await page.getByRole('button', { name: 'Get recipe' }).click();

  const message = page.getByText('The site refused the request. Add this recipe by hand.');
  await expect(message).toBeVisible();
  const box = page.getByRole('status').filter({ has: message });
  const button = box.getByRole('link', { name: 'Add by hand' });

  const [boxRect, messageRect, buttonRect] = await Promise.all([
    box.boundingBox(),
    message.boundingBox(),
    button.boundingBox(),
  ]);
  // Under the message, aligned to its left edge, and only as wide as its label.
  expect(Math.abs(buttonRect!.x - messageRect!.x)).toBeLessThanOrEqual(1);
  expect(buttonRect!.y).toBeGreaterThan(messageRect!.y);
  expect(buttonRect!.width).toBeLessThan(boxRect!.width / 2);
  // A thumb-sized target.
  expect(buttonRect!.height).toBeGreaterThanOrEqual(48);

  // A fill that stands off the box, in the light theme and the dark one.
  const fill = (el: Element) => getComputedStyle(el).backgroundColor;
  expect(await button.evaluate(fill)).not.toBe(await box.evaluate(fill));
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect
    .poll(async () => (await button.evaluate(fill)) !== (await box.evaluate(fill)))
    .toBe(true);
}

test('the import error button is a visible, label-sized button on a phone', async ({ page }) => {
  await expectAddByHandLooksLikeAButton(page);
});

test.describe('at desktop width', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('the import error button is a visible, label-sized button', async ({ page }) => {
    await expectAddByHandLooksLikeAButton(page);
  });
});
