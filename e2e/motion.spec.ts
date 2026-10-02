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
  // And let the library's first fetches finish: WebKit can fail or stall a
  // goto() that starts while they are in flight ("internal error", or a load
  // that never fires), which CI hit on the step straight after sign-in.
  await page.waitForLoadState('networkidle');
}

/**
 * Waits until the screen the URL names is on stage and every item the
 * transition marked has come to rest: fully opaque, no transform. The entrance
 * runs for a few hundred ms after the URL changes, and late data starts its
 * own, so this polls rather than reading once.
 *
 * Right after a tap the leaving screen's items can still read as at rest (the
 * stagger has not reached them), so the stage itself must say `in` for this
 * path, and must still say so once any exit could have run out. Otherwise the
 * next step starts mid-exit and only re-aims a hold already in flight.
 */
async function expectSettled(page: Page) {
  const settled = () =>
    page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>('[data-page-phase]');
      if (stage?.dataset.pagePhase !== 'in') return false;
      if (stage.dataset.motionKey !== `${location.pathname}:in`) return false;
      return [...document.querySelectorAll('[data-motion-item]')].every((el) => {
        const { opacity, transform } = getComputedStyle(el);
        // "none", or the identity matrix once a finished animation has filled.
        return (
          opacity === '1' && (transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)')
        );
      });
    });
  await expect.poll(settled).toBe(true);
  // Longer than the longest exit (250 ms plus the stagger cap).
  await page.waitForTimeout(500);
  await expect.poll(settled).toBe(true);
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

/**
 * Starts recording whether the stage ever enters the exit phase. The hold
 * lasts about 350 ms, too short to catch by polling, so an observer installed
 * before the click keeps the answer until the test reads it.
 */
async function watchForExit(page: Page) {
  await page.evaluate(() => {
    const w = window as Window & { __sawExit?: boolean };
    w.__sawExit = false;
    const check = () => {
      if (document.querySelector('[data-page-phase="out"]')) w.__sawExit = true;
    };
    new MutationObserver(check).observe(document.body, {
      attributes: true,
      attributeFilter: ['data-page-phase'],
      childList: true,
      subtree: true,
    });
  });
}

const sawExit = (page: Page) =>
  page.evaluate(() => (window as Window & { __sawExit?: boolean }).__sawExit === true);

// docs/specs/FIX-redirect-cancels-page-transition.md. The first Plan tap after
// sign-in swiped and every one after it only rose. Once the week is cached the
// pill links straight to it (#88), so the warm hop is a plain tab switch.
test('Plan swipes on a warm cache, not only the first time', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(/\/plan\//);
  await expectSettled(page);
  await page.getByRole('link', { name: 'Recipes' }).click();
  await expect(page).toHaveURL(/\/recipes$/);
  await expectSettled(page);

  await watchForExit(page);
  await page.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(/\/plan\//);
  await expectSettled(page);
  expect(await sawExit(page)).toBe(true);
});

// #88: the pill used to link to /plan, never to the week on screen, so a second
// tap on Plan pushed a new path. The screen started leaving before the redirect
// brought it back, and slid off and rose again as itself. With the week cached
// the pill links to the path on screen, and the tap lands like any same-tab tap.
test('a second tap on Plan, already on Plan, does not swipe', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(/\/plan\//);
  await expectSettled(page);
  const week = page.url();

  await watchForExit(page);
  await page.getByRole('link', { name: 'Plan' }).click();
  await expect(page).toHaveURL(week);
  await expectSettled(page);
  expect(await sawExit(page)).toBe(false);
});

// #88: the same for Shop, whose bare /shop redirects to the week's list.
test('a second tap on Shop, already on Shop, does not swipe', async ({ page }) => {
  await signIn(page);

  await page.getByRole('link', { name: 'Shop' }).click();
  await expect(page).toHaveURL(/\/plan\/[^/]+\/shop/);
  await expectSettled(page);
  const list = new URL(page.url()).pathname;

  await watchForExit(page);
  await page.getByRole('link', { name: 'Shop' }).click();
  await expect(page).toHaveURL((url) => url.pathname === list);
  await expectSettled(page);
  expect(await sawExit(page)).toBe(false);
});
