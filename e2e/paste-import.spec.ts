import { extractFromText } from '../netlify/functions/lib/extract/text';
import { expect, test } from './fixtures';

// #99: a site refuses the link import, so the person pastes what they copied
// from the page and saves it. Needs the local stack (`npx supabase start`).
// The function is stubbed: the link import answers with the site's 403, and
// the paste is read by the real extractor, as the function would read it.
test('a refused link: paste the recipe text instead, preview it, and save it', async ({ page }) => {
  const stamp = Date.now();
  const title = `Pasted Tomato Soup ${stamp}`;
  const link = `https://blocked.example.com/tomato-soup-${stamp}`;
  const copied = [
    title,
    'Prep Time',
    '10',
    'minutes',
    'Servings',
    '4',
    'Ingredients',
    '▢ 2 tablespoons olive oil',
    '▢ 1 onion',
    'Instructions',
    '1. Heat the oil.',
    '2. Add the onion.',
  ].join('\n');

  await page.route('**/.netlify/functions/import-recipe', async (route) => {
    const body = route.request().postDataJSON() as { url?: string; text?: string };
    if (body.text === undefined) {
      await route.fulfill({ status: 502, json: { error: 'http_error', status: 403 } });
      return;
    }
    await route.fulfill({
      json: { url: body.url ?? null, recipes: extractFromText(body.text, body.url ?? null) },
    });
  });

  await page.goto('/recipes');
  const signIn = page.getByRole('button', { name: 'Sign in as local test user' });
  await signIn.click();
  await expect(signIn).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/recipes/import');
  await page.getByLabel('Recipe link').fill(link);
  await page.getByRole('button', { name: 'Get recipe' }).click();

  const paste = page.getByRole('button', { name: 'Paste the recipe instead' });
  await expect(paste).toBeVisible();
  expect((await paste.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await paste.click();

  // #120: the paste page is its own page, standing in for the link page.
  await expect(page).toHaveURL(/\/recipes\/import\/paste$/);
  await expect(page.getByLabel('Source link (optional)')).toHaveValue(link);
  await page.getByLabel('Recipe text').fill(copied);
  await page.getByRole('button', { name: 'Get recipe' }).click();

  await expect(page.getByLabel('Title')).toHaveValue(title);
  await expect(page.getByRole('textbox', { name: 'Ingredients' })).toHaveValue(
    '2 tablespoons olive oil\n1 onion',
  );
  await expect(page.getByLabel('Servings')).toHaveValue('4');
  await expect(
    page.getByText('The recipe was read from the pasted text. Check every field.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  // Back from the saved recipe leaves the import pages behind (#120). A move
  // inside the app fires no load event, so wait only for the URL (#123).
  await page.goBack({ waitUntil: 'commit' });
  await expect(page).toHaveURL(/\/recipes(\?|$)/);
});
