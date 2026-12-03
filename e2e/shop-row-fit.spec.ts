import { expect, test, type Page } from './fixtures';

// A Shop row fits its card at iPhone width: a long name in a foldable aisle
// (#150), and a staple's purchase hint beside its quantity (#110). Needs the
// local stack (`npx supabase start`), like shopping.spec.ts.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** A Sunday far in the future, drawn from 100 000 of them, so no earlier run made its plan. */
function freshWeek() {
  const day = new Date(Date.UTC(5000, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 7 * Math.floor(Math.random() * 100_000));
  return day.toISOString().slice(0, 10);
}

/** Names no catalog knows, so every row lands in Other with the Pick aisle chip. */
async function add(page: Page, name: string) {
  await page.getByLabel(/^Add something to /).fill(name);
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

/** The rows whose options button sits past their aisle card's right edge. */
const outside = (page: Page) =>
  page.locator('[data-aisle]').evaluateAll((cards) =>
    cards.flatMap((card) => {
      const edge = card.getBoundingClientRect().right;
      return [...card.querySelectorAll('[data-row-id]')]
        .filter((row) => {
          const options = row.querySelector('button[aria-label$=" options"]')!;
          return options.getBoundingClientRect().right > edge + 0.5;
        })
        .map((row) => row.textContent);
    }),
  );

test('rows in an aisle with a long name and a Pick aisle item stay inside the card', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/plan/${freshWeek()}/shop`);
  const long = 'Qinstant or rapid-rise yeast, the big jar from the baking aisle';
  await add(page, 'Qplastic wrap');
  await add(page, long);
  await add(page, 'Qflaky salt');
  const other = page.locator('[data-aisle="Other"]');
  await expect(other.getByRole('button', { name: 'Pick aisle' }).first()).toBeVisible();

  expect(await outside(page)).toEqual([]);
  // The long name truncates rather than widening its row.
  const name = other.locator('.list-strike', { hasText: long });
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

  // Folded and opened again, the rows still fit.
  const header = other.getByRole('button', { name: /^Other/ });
  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(long, { exact: true })).toBeVisible();
  await expect.poll(() => outside(page)).toEqual([]);
});

const intersects = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('a staple with a purchase hint keeps the hint clear of its quantity', async ({ page }) => {
  const week = freshWeek();
  // Letters only, so the recipe line parses to this one catalog name.
  const letters = Math.random()
    .toString(36)
    .replace(/[^a-z]/g, '');
  const ingredient = `qmilk${letters}`;
  await signIn(page);

  // Like the household's milk: a liquid sold by the half gallon, and a staple.
  await page.goto('/settings');
  await page.getByRole('button', { name: /Ingredient catalog/ }).click();
  await page.getByLabel('New ingredient name').fill(ingredient);
  await page.getByLabel('New ingredient name').press('Enter');
  await page.getByRole('button', { name: `Edit ${ingredient}` }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Purchase unit').fill('gallon');
  await sheet.getByLabel('Size', { exact: true }).fill('0.5');
  const staple = sheet.getByRole('checkbox', { name: /^Staple/ });
  await staple.click();
  await expect(staple).toBeChecked();
  const liquid = sheet.getByRole('checkbox', { name: /^Liquid/ });
  await liquid.click();
  await expect(liquid).toBeChecked();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();

  await page.goto('/recipes/new');
  const title = `Staple Hint ${Date.now()}`;
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill(`2 cups ${ingredient}`);
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const recipeId = new URL(page.url()).pathname.split('/')[2]!;
  await page.goto(`/recipes/${recipeId}?week=${week}&day=u`);
  await page.getByRole('button', { name: 'Add to Unscheduled' }).click();
  await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  await page.getByRole('button', { name: 'Generate list' }).click();
  await expect(page.getByText('List is ready')).toBeVisible();

  await page.goto(`/plan/${week}/shop`);
  const row = page.locator('[data-aisle] [data-row-id]', { hasText: ingredient });
  await expect(row.getByText('check pantry')).toBeVisible();
  const hint = row.getByText('¼ gallon, buy 1 half gallon');
  const quantity = row.getByText('16 fl oz', { exact: true });
  const options = row.getByRole('button', { name: `${ingredient} options` });
  await expect(hint).toBeVisible();

  const hintBox = (await hint.boundingBox())!;
  expect(intersects(hintBox, (await quantity.boundingBox())!)).toBe(false);
  expect(intersects(hintBox, (await options.boundingBox())!)).toBe(false);
  // Two lines of 12 px text at most: the old layout broke it into five, one word each.
  expect(hintBox.height).toBeLessThanOrEqual(40);
  // Name, badge and hint: the old layout's column of words made the row about 115 px.
  expect((await row.boundingBox())!.height).toBeLessThanOrEqual(104);
});
