import { fileURLToPath } from 'node:url';
import { extractFromText } from '../netlify/functions/lib/extract/text';
import { expect, test } from './fixtures';

// #102: a recipe saved as a PDF (a page printed to PDF by a browser,
// src/test/pdf/recipe.pdf) is read on the phone and its text imported. Needs
// the local stack (`npx supabase start`). The function is stubbed, reading the
// text with the real extractor, as the function would.
const RECIPE_PDF = fileURLToPath(new URL('../src/test/pdf/recipe.pdf', import.meta.url));

test('upload a PDF: read on the phone, preview it, and save it', async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  await page.route('**/.netlify/functions/import-recipe', async (route) => {
    const body = route.request().postDataJSON() as { url?: string; text: string };
    sent.push(body);
    await route.fulfill({
      json: { url: body.url ?? null, recipes: extractFromText(body.text, body.url ?? null) },
    });
  });
  // Every request stays on our own origin and the local stack.
  const outside: string[] = [];
  page.on('request', (request) => {
    const { hostname } = new URL(request.url());
    if (!['localhost', '127.0.0.1'].includes(hostname)) outside.push(request.url());
  });

  await page.goto('/recipes');
  const signIn = page.getByRole('button', { name: 'Sign in as local test user' });
  await signIn.click();
  await expect(signIn).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // #120: Upload a PDF is its own page, from the Add recipe menu.
  await page.getByRole('button', { name: 'Add recipe' }).click();
  const upload = page.getByRole('menuitem', { name: 'Upload a PDF' });
  // The menu opens with a short zoom from 95%: measure the row once it has
  // landed, not mid-zoom (47.998 px is 48 px still scaled down).
  await page
    .getByRole('menu')
    .evaluate((menu) => Promise.all(menu.getAnimations({ subtree: true }).map((a) => a.finished)));
  expect((await upload.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await upload.click();
  await expect(page).toHaveURL(/\/recipes\/import\/pdf$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('From a PDF');

  // One tap on Choose a PDF opens the file picker.
  const choose = page.getByRole('button', { name: 'Choose a PDF' });
  expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()]);
  await chooser.setFiles(RECIPE_PDF);
  await expect(page.getByText('recipe.pdf')).toBeVisible();

  await page.getByRole('button', { name: 'Get recipe' }).click();
  // The PDF's own title, without the site name the browser printed after it.
  await expect(page.getByLabel('Title')).toHaveValue('Weeknight Lentil Soup');
  await expect(page.getByRole('textbox', { name: 'Ingredients' })).toHaveValue(
    [
      '1 cup dried brown lentils',
      '1 onion, diced',
      '2 carrots, sliced',
      '4 cups vegetable broth',
      '1 teaspoon ground cumin',
    ].join('\n'),
  );
  await expect(page.getByLabel('Servings')).toHaveValue('4');
  await expect(
    page.getByText('The recipe was read from the PDF. Check every field.'),
  ).toBeVisible();

  // Only the text went to the function: no file, no header or footer.
  expect(sent).toHaveLength(1);
  expect(Object.keys(sent[0]!)).toEqual(['text']);
  expect(sent[0]!.text).toContain('1 cup dried brown lentils');
  expect(sent[0]!.text).not.toContain('kitchen.example');

  const title = `Weeknight Lentil Soup ${Date.now()}`;
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  expect(outside).toEqual([]);
});

// #102: a page with over 100 text items, like a real printed recipe page;
// pdf.js streams a page's text from its worker in chunks of 100. If the read
// fails, the browser's own error is printed.
const LONG_PDF = fileURLToPath(new URL('../src/test/pdf/recipe-long.pdf', import.meta.url));

test('upload a PDF whose page has over 100 text items', async ({ page }) => {
  await page.route('**/.netlify/functions/import-recipe', async (route) => {
    const body = route.request().postDataJSON() as { url?: string; text: string };
    await route.fulfill({
      json: { url: body.url ?? null, recipes: extractFromText(body.text, body.url ?? null) },
    });
  });
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await page.goto('/recipes');
  const signIn = page.getByRole('button', { name: 'Sign in as local test user' });
  await signIn.click();
  await expect(signIn).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/recipes/import/pdf');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose a PDF' }).click(),
  ]);
  await chooser.setFiles(LONG_PDF);

  const getRecipe = page.getByRole('button', { name: 'Get recipe' });
  const failed = page.getByText(/could not be read|no readable text|did not load/);
  await expect
    .poll(async () =>
      (await failed.isVisible()) ? 'failed' : (await getRecipe.isEnabled()) ? 'read' : 'reading',
    )
    .not.toBe('reading');
  if (await failed.isVisible()) {
    const code = await page.getByRole('button', { name: /Error code/ }).textContent();
    throw new Error(`The PDF was not read (${code}). Browser errors:\n${consoleErrors.join('\n')}`);
  }

  await getRecipe.click();
  await expect(page.getByLabel('Title')).toHaveValue('Pantry Minestrone');
  await expect(page.getByRole('textbox', { name: 'Ingredients' })).toHaveValue(
    /^1 cups vegetable number 1\n[\s\S]*\n60 cups vegetable number 60$/,
  );
});

// #102: a meal-kit card (Mealime prints like this): cookware and ingredients
// side by side, each step's number in the margin and its ingredients under it.
// Read straight across, it found no recipe.
const CARD_PDF = fileURLToPath(new URL('../src/test/pdf/recipe-card.pdf', import.meta.url));

test('upload a meal-kit card PDF: the ingredients and steps come through', async ({ page }) => {
  await page.route('**/.netlify/functions/import-recipe', async (route) => {
    const body = route.request().postDataJSON() as { url?: string; text: string };
    await route.fulfill({
      json: { url: body.url ?? null, recipes: extractFromText(body.text, body.url ?? null) },
    });
  });

  await page.goto('/recipes');
  const signIn = page.getByRole('button', { name: 'Sign in as local test user' });
  await signIn.click();
  await expect(signIn).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/recipes/import/pdf');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose a PDF' }).click(),
  ]);
  await chooser.setFiles(CARD_PDF);
  const getRecipe = page.getByRole('button', { name: 'Get recipe' });
  await expect(getRecipe).toBeEnabled();
  await getRecipe.click();

  await expect(page.getByLabel('Title')).toHaveValue('Lemon Herb Chicken Rice');
  await expect(page.getByRole('textbox', { name: 'Ingredients' })).toHaveValue(
    [
      '1 lb chicken thighs, boneless skinless',
      '1 cup long grain white rice',
      '2 lemons',
      'olive oil',
      'salt',
    ].join('\n'),
  );
  await expect(page.getByLabel('Servings')).toHaveValue('2');
});
