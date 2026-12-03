import { expect, test } from './fixtures';

// #143, docs/specs/143-loading-screen.md. The loading screen is markup in
// index.html, so it has to be there with no JavaScript at all, and gone once
// the app has something to show.

const splash = '#splash';

test('the splash is painted before any of the bundle has run', async ({ page }) => {
  // The suite runs against a build, so the app is whatever /assets/*.js holds.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/recipes');

  await expect(page.locator(splash)).toBeVisible();
  // One status message for assistive tech; the tile and the line are hidden from it.
  await expect(page.getByRole('status')).toHaveCount(1);
  await expect(page.locator(`${splash} .splash-sr`)).toHaveText('Loading');
  await expect(page.locator(`${splash} svg`)).toHaveCount(1);
  await expect(page.locator(`${splash} .splash-tile`)).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator(`${splash} .splash-line`)).toHaveAttribute('aria-hidden', 'true');
});

test('the line only shows once loading has run past a second', async ({ page }) => {
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/recipes');

  const line = page.locator(`${splash} .splash-line`);
  await expect(line).toHaveText('Getting the list ready');
  // Invisible to begin with, and held there by a 1 s animation delay.
  expect(await line.evaluate((el) => getComputedStyle(el).animationDelay)).toBe('1s');
  expect(await line.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  await expect.poll(() => line.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

test('the splash goes once the app has a screen to show', async ({ page }) => {
  await page.goto('/recipes');
  // Signed out, so the gate resolves to the sign-in screen.
  await expect(page.getByRole('button', { name: 'Sign in as local test user' })).toBeVisible();
  await expect(page.locator(splash)).toHaveCount(0);
});

test('the splash goes on a page outside the auth gate', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator(splash)).toHaveCount(0);
});

test.describe('dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('the splash uses the dark page background', async ({ page }) => {
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.goto('/recipes');
    const background = await page
      .locator(splash)
      .evaluate((el) => getComputedStyle(el).backgroundImage);
    // --color-bg-top's dark value, #1e1915.
    expect(background).toContain('rgb(30, 25, 21)');
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the tile does not breathe', async ({ page }) => {
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.goto('/recipes');
    const animation = await page
      .locator(`${splash} .splash-tile`)
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe('none');
  });
});
