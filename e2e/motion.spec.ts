import { expect, test, type Page } from '@playwright/test';

// P4-04, docs/design/motion.md. The transition holds a screen while it leaves,
// so the risk it carries is content stranded off frame or left invisible. Both
// runs below end on the destination and check that nothing is still moving.
// Needs the local stack (`npx supabase start`) and `npm run dev:local`, like
// the other specs here.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  // Sign-in restores the route it was asked from (/recipes) once; wait for it
  // so a later goto() is not pulled back to the library.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/**
 * Waits until every item the transition marked has come to rest: fully opaque,
 * no transform. The entrance runs for a few hundred ms after the URL changes,
 * and late data starts its own, so this polls rather than reading once.
 */
async function expectSettled(page: Page) {
  await expect
    .poll(() =>
      page.$$eval('[data-motion-item]', (items) =>
        items.every((el) => {
          const { opacity, transform } = getComputedStyle(el);
          // "none", or the identity matrix once a finished animation has filled.
          return (
            opacity === '1' && (transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)')
          );
        }),
      ),
    )
    .toBe(true);
}

test('a tab switch lands with every item in place', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(/\/plan\//);

  await expect(page.locator('[data-motion-item]').first()).toBeAttached();
  await expectSettled(page);

  // The nav pill is outside the stage: it never moves and never leaves.
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  expect(await page.locator('nav[aria-label="Main"] [data-motion-item]').count()).toBe(0);
});

test('with reduced motion the route commits with no travel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  // Nothing is ever held on its way out, so no screen enters the exit phase.
  await expect(page.locator('[data-page-phase="out"]')).toHaveCount(0);

  await expectSettled(page);
});

// P5-04: tapping through the tabs faster than a screen can leave. The hold is
// the first one's, not one per tap, so the last screen tapped arrives and
// settles rather than the stage sitting empty with its entrance spent.
test('tabs tapped in quick succession land on the last one, settled', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'Plan' }).click();
  await page.getByRole('link', { name: 'Shop' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();

  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('[data-motion-item]').first()).toBeAttached();
  await expectSettled(page);
});
