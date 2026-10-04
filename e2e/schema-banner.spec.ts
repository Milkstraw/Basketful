import { expect, test, type Page } from './fixtures';

// #87: the app says so when the database is behind it. Needs the local stack
// (`npx supabase start`), which has every migration applied, so the app finds
// the database current. The "behind" case stubs what the hosted project says
// before migration 0032 has been pasted in: no such table.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

const banner = (page: Page) => page.getByText('The database needs an update.');

test('a database that is up to date shows no banner', async ({ page }) => {
  // Listen first: the answer can arrive before sign-in has finished.
  const asked = page.waitForResponse((r) => r.url().includes('/rest/v1/schema_info'));
  await signIn(page);
  // The check ran, and the database said it is current.
  expect((await asked).status()).toBe(200);
  await expect(banner(page)).toBeHidden();
});

test('a database without schema_info shows the banner, which can be dismissed', async ({
  page,
}) => {
  await page.route('**/rest/v1/schema_info*', (route) =>
    route.fulfill({
      status: 404,
      json: {
        code: 'PGRST205',
        details: null,
        hint: null,
        message: "Could not find the table 'public.schema_info' in the schema cache",
      },
    }),
  );
  await signIn(page);
  await expect(banner(page)).toBeVisible();
  // The app keeps working underneath it.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const dismiss = page.getByRole('button', { name: 'Dismiss' });
  expect((await dismiss.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await dismiss.click();
  await expect(banner(page)).toBeHidden();
});
