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

  await page.goto('/recipes/import');
  const upload = page.getByRole('button', { name: 'Upload a PDF' });
  expect((await upload.boundingBox())!.height).toBeGreaterThanOrEqual(48);

  // The tap opens the file picker straight away.
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), upload.click()]);
  await chooser.setFiles(RECIPE_PDF);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('From a PDF');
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
