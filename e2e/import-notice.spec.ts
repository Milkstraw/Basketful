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

  const message = page.getByText(
    'The site refused the request. Paste the recipe text instead, or add it by hand.',
  );
  await expect(message).toBeVisible();
  const box = page.getByRole('status').filter({ has: message });
  // #99 put "Paste the recipe instead" first, with Add by hand beside it.
  const first = box.getByRole('button', { name: 'Paste the recipe instead' });
  const button = box.getByRole('link', { name: 'Add by hand' });

  const [boxRect, messageRect, firstRect, buttonRect] = await Promise.all([
    box.boundingBox(),
    message.boundingBox(),
    first.boundingBox(),
    button.boundingBox(),
  ]);
  // Under the message, the first aligned to its left edge, each only as wide as its label.
  expect(Math.abs(firstRect!.x - messageRect!.x)).toBeLessThanOrEqual(1);
  for (const rect of [firstRect!, buttonRect!]) {
    expect(rect.y).toBeGreaterThan(messageRect!.y);
    expect(rect.width).toBeLessThan(boxRect!.width * 0.75);
    // A thumb-sized target.
    expect(rect.height).toBeGreaterThanOrEqual(48);
  }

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
