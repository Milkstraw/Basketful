import { expect, test, type Page } from './fixtures';

// #144, docs/specs/144-live-list-motion.md. A checked row is held, then
// carried to its slot, and the rest of the list keeps answering meanwhile; an
// aisle folds away and flags what has needed buying since. Needs the local
// stack (`npx supabase start`), like shopping.spec.ts.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** A Sunday far in the future, so no earlier run has made its plan. */
function freshWeek() {
  const day = new Date(Date.UTC(2400, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 7 * Math.floor(Math.random() * 100_000));
  return day.toISOString().slice(0, 10);
}

/** Names no catalog knows, so every row lands in the one aisle, Other. */
async function add(page: Page, name: string) {
  await page.getByLabel(/^Add something to /).fill(name);
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

const other = (page: Page) => page.locator('[data-aisle="Other"]');
/** The aisle's rows top to bottom, as the document has them. */
const rows = (page: Page) =>
  other(page)
    .locator('[data-row-id] .list-strike')
    .evaluateAll((els) => els.map((el) => el.textContent?.trim()));

/** No row is being carried, and none is anywhere but its own slot. */
async function expectAtRest(page: Page) {
  await expect
    .poll(() =>
      other(page)
        .locator('[data-row-id]')
        .evaluateAll((els) =>
          els.every((el) => !el.hasAttribute('data-lift') && el.getAnimations().length === 0),
        ),
    )
    .toBe(true);
}

test('a check-off reorders the list while another row is tapped mid-animation', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/plan/${freshWeek()}/shop`);
  await add(page, 'Qapple');
  await add(page, 'Qbanana');
  await add(page, 'Qcarrot');
  expect(await rows(page)).toEqual(['Qapple', 'Qbanana', 'Qcarrot']);

  const apple = page.getByRole('checkbox', { name: 'Mark Qapple bought' });
  const banana = page.getByRole('checkbox', { name: 'Mark Qbanana bought' });

  await apple.click();
  await expect(apple).toBeChecked();
  // The row is held about half a second before it moves. That window is too
  // short to assert on from here; ShoppingPage.test.tsx holds it with a clock.

  // A second row, tapped while the first is still held or in flight, answers
  // straight away. Nothing is queued behind the animation.
  await banana.click();
  await expect(banana).toBeChecked();

  // Both end up below the row still to buy, in list order, and nothing is left moving.
  await expect.poll(() => rows(page)).toEqual(['Qcarrot', 'Qapple', 'Qbanana']);
  await expectAtRest(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 thing to buy');

  // Un-ticking carries a row back up.
  await apple.click();
  await expect(apple).not.toBeChecked();
  await expect.poll(() => rows(page)).toEqual(['Qapple', 'Qcarrot', 'Qbanana']);
  await expectAtRest(page);
});

test('a minimized aisle flags an item added to it, and remembers across a reload', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/plan/${freshWeek()}/shop`);
  await add(page, 'Qapple');
  await add(page, 'Qbanana');

  const header = other(page).getByRole('button', { name: /^Other/ });
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  const box = await header.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(header).toContainText('2 left');
  // Folded away: the rows are gone from view and from the tab order.
  await expect(page.getByText('Qapple', { exact: true })).toBeHidden();

  // An item added while it is folded: the aisle stays shut and counts it.
  await page.getByLabel(/^Add something to /).fill('Qcarrot');
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(header).toContainText('3 left');
  await expect(other(page).getByText('1 new item')).toBeAttached();
  await expect(header).toHaveAttribute('aria-expanded', 'false');

  // Saved on the phone: the same after a reload.
  await page.reload();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(other(page).getByText('1 new item')).toBeAttached();

  // Opening it clears the count and shows the rows.
  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(other(page).getByText('1 new item')).toHaveCount(0);
  await expect(page.getByText('Qcarrot', { exact: true })).toBeVisible();

  // Minimize all, then Open all.
  await page.getByRole('button', { name: 'Minimize all' }).click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('button', { name: 'Open all' }).click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a check-off still reorders the list, with nothing travelling', async ({ page }) => {
    await signIn(page);
    await page.goto(`/plan/${freshWeek()}/shop`);
    await add(page, 'Qapple');
    await add(page, 'Qbanana');

    await page.getByRole('checkbox', { name: 'Mark Qapple bought' }).click();
    await expect.poll(() => rows(page)).toEqual(['Qbanana', 'Qapple']);
    // A fade at most: no row is ever drawn away from its slot.
    const travelling = await other(page)
      .locator('[data-row-id]')
      .evaluateAll((els) =>
        els.some((el) => {
          const { transform } = getComputedStyle(el);
          return transform !== 'none' && transform !== 'matrix(1, 0, 0, 1, 0, 0)';
        }),
      );
    expect(travelling).toBe(false);
  });
});
