import { expect, test } from '@playwright/test';

test('deep link serves the app', async ({ page }) => {
  await page.goto('/recipes/abc');
  await expect(page.getByRole('heading', { name: 'Basketful' })).toBeVisible();
});
