import { expect, test, type Page } from './fixtures';

// #133: Finish shopping lives on the list; "Everything's cooked" on the plan
// carries an uncooked meal into next week, and leaving "add again" off keeps
// its ingredients off next week's list. Needs the local stack
// (`npx supabase start`), like shopping.spec.ts.

async function signIn(page: Page) {
  await page.goto('/recipes');
  const button = page.getByRole('button', { name: 'Sign in as local test user' });
  await button.click();
  await expect(button).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** A Sunday far in the future, drawn from 100 000 of them, so no earlier run has planned it or the week after. */
function freshWeek() {
  const day = new Date(Date.UTC(2400, 0, 1));
  day.setUTCDate(day.getUTCDate() - day.getUTCDay() + 14 * Math.floor(Math.random() * 100_000));
  return day.toISOString().slice(0, 10);
}

const addDays = (date: string, days: number) => {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

test('finish shopping on the list, then carry an uncooked meal into next week', async ({
  page,
}) => {
  const week = freshWeek();
  const next = addDays(week, 7);
  const title = `Smoke Parsnip Mash ${Date.now()}`;
  await signIn(page);

  await page.goto('/recipes/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Servings').fill('4');
  await page.getByLabel('Ingredients').fill('3 parsnips');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const id = new URL(page.url()).pathname.split('/')[2]!;

  await page.goto(`/recipes/${id}?week=${week}&day=u`);
  await page.getByRole('button', { name: 'Add to Unscheduled' }).click();
  await expect(page).toHaveURL(new RegExp(`/plan/${week}$`));
  await page.getByRole('button', { name: 'Generate list' }).click();
  await expect(page.getByText('List is ready')).toBeVisible();
  // Shopping is no longer finished from the plan.
  await expect(page.getByRole('button', { name: 'Finish shopping' })).toHaveCount(0);

  // Finish shopping, from the bottom of the list.
  await page.goto(`/plan/${week}/shop`);
  await expect(page.getByRole('checkbox', { name: /^Mark parsnip/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Finish shopping' }).click();
  await page.getByRole('button', { name: 'Just finish' }).click();
  await expect(page.getByText('Shopping is done.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish shopping' })).toHaveCount(0);

  // Everything's cooked: the unrated meal starts ticked to move; "add again" stays off.
  await page.goto(`/plan/${week}`);
  await page.getByRole('button', { name: "Everything's cooked" }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('checkbox', { name: `Move ${title} to next week` })).toBeChecked();
  await expect(
    sheet.getByRole('checkbox', { name: `Add the ingredients for ${title} to the list again` }),
  ).not.toBeChecked();
  await sheet.getByRole('button', { name: 'Done, move 1 to next week' }).click();
  await expect(page.getByText("Everything's cooked.")).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('0 dinners planned');

  // Next week has the meal, marked bought, and its list leaves the parsnips out.
  await page.goto(`/plan/${next}`);
  await expect(page.getByText(title)).toBeVisible();
  await expect(page.getByText('Ingredients already bought')).toBeVisible();
  await page.getByRole('button', { name: 'Generate list' }).click();
  await expect(page.getByText('List is ready')).toBeVisible();
  await page.goto(`/plan/${next}/shop`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('0 things to buy');
  await expect(page.getByRole('checkbox', { name: /^Mark parsnip/ })).toHaveCount(0);
});
