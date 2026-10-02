import { test as base, expect, type Page } from '@playwright/test';

// #92: WebKit can stall or fail a navigation that starts while the page it
// leaves still has requests in flight: the new document arrives but its
// script, styles or data never finish ("load" never fires), or the goto fails
// with an internal error. Every such CI failure had a font, a module or an
// API call still open on the outgoing page. So every goto and reload here
// first lets the current page's network go quiet.

/** Waits until the page has had no requests in flight for half a second. */
export async function settle(page: Page) {
  // A fresh page has nothing to wait for; never let this step fail a test.
  await page.waitForLoadState('networkidle').catch(() => {});
}

export const test = base.extend({
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (...args) => {
      await settle(page);
      return goto(...args);
    };
    page.reload = async (...args) => {
      await settle(page);
      return reload(...args);
    };
    await provide(page);
  },
});

export { expect };
export type { Locator, Page } from '@playwright/test';
