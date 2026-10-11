import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createQueryClient } from '@/app/queryClient';
import { ImportRecipePage } from './ImportRecipePage';
import { FunctionError, type ImportResult } from './importApi';
import { APP_VERSION } from '@/features/releases/version';
import { PdfError } from './pdfImport';

const tables: Record<string, unknown[]> = {
  tags: [
    { id: 't-american', family: 'cuisine', slug: 'american', label: 'American', synonyms: [] },
    { id: 't-soup', family: 'dish_type', slug: 'soup', label: 'Soup', synonyms: ['soup'] },
  ],
  ingredient_catalog: [],
};

const rpc = vi.fn();
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: toastError } }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => {
        const result = Promise.resolve({ data: tables[table], error: null });
        return Object.assign(result, { order: () => result });
      },
    }),
    rpc: (...args: unknown[]) => rpc(...args),
  },
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

const api = vi.hoisted(() => ({
  importRecipe: vi.fn(),
  importText: vi.fn(),
  findExistingRecipe: vi.fn(),
  reimportRecipe: vi.fn(),
  postFunction: vi.fn(),
}));
vi.mock('./importApi', async (original) => ({
  ...(await original<typeof import('./importApi')>()),
  ...api,
}));
// #102: the lazily loaded PDF reader. `loads` counts requests for the chunk.
const pdfReader = vi.hoisted(() => ({ loads: 0, readPdf: vi.fn() }));
vi.mock('./pdfLoader', () => ({
  loadPdfReader: async () => {
    pdfReader.loads += 1;
    return { readPdf: (...a: unknown[]) => pdfReader.readPdf(...a) };
  },
}));
const copyRecipeImage = vi.fn();
vi.mock('./images', () => ({ copyRecipeImage: (...a: unknown[]) => copyRecipeImage(...a) }));
const units = vi.hoisted(() => ({ system: 'us', pending: false }));
vi.mock('./detailApi', async (original) => ({
  ...(await original<typeof import('./detailApi')>()),
  usePlanDefaults: () => ({
    data: units.pending
      ? undefined
      : { defaultServings: 4, weekStartDow: 0, unitSystem: units.system },
  }),
}));

const imported: ImportResult = {
  url: 'https://www.example.com/lentil-soup/',
  recipes: [
    {
      confidence: 'high',
      source: 'jsonld',
      title: 'Lentil Soup',
      description: null,
      ingredients: ['1 cup lentils', '4 cups stock'],
      instructions: [{ text: 'Simmer.' }],
      servings: 4,
      yieldText: null,
      prepMinutes: 10,
      cookMinutes: 30,
      totalMinutes: 40,
      image: 'https://cdn.example.com/soup.jpg',
      keywords: [],
      recipeCuisine: ['American'],
      recipeCategory: [],
      suitableForDiet: [],
      notes: 'Add the lemon last.',
      snapshot: { '@type': 'Recipe', name: 'Lentil Soup' },
    },
  ],
};

const pdfText = 'Lentil Soup\nIngredients\n1 cup lentils\n4 cups stock';

const pastedRecipe = {
  ...imported.recipes[0]!,
  confidence: 'low' as const,
  source: 'heuristic' as const,
  image: null,
  recipeCuisine: [],
  snapshot: { text: 'Lentil Soup\nIngredients\n1 cup lentils\n4 cups stock' },
};

beforeEach(() => {
  units.system = 'us';
  units.pending = false;
  rpc.mockReset().mockResolvedValue({
    data: [{ recipe_id: 'r1', version_id: 'v1', version_updated_at: 'now' }],
    error: null,
  });
  api.importRecipe.mockReset().mockResolvedValue(imported);
  api.importText.mockReset().mockResolvedValue({ ...imported, url: null, recipes: [pastedRecipe] });
  api.findExistingRecipe.mockReset().mockResolvedValue(null);
  api.reimportRecipe.mockReset().mockResolvedValue(undefined);
  // The image preview: a failed load shows the placeholder, which is fine here.
  api.postFunction.mockReset().mockRejectedValue(new FunctionError(502, 'http_error', 403));
  copyRecipeImage.mockReset().mockResolvedValue('h1/r1.jpg');
  pdfReader.loads = 0;
  pdfReader.readPdf.mockReset().mockResolvedValue({ text: pdfText, title: 'Grandma Soup' });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

/** #120: each import page has its own route, as in App.tsx. */
function renderPage(client = new QueryClient(), path = '/recipes/import') {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/recipes', path]} initialIndex={1}>
        <Routes>
          <Route path="/recipes" element={<h1>Recipes</h1>} />
          <Route path="/recipes/import" element={<ImportRecipePage key="link" mode="link" />} />
          <Route
            path="/recipes/import/paste"
            element={<ImportRecipePage key="paste" mode="paste" />}
          />
          <Route path="/recipes/import/pdf" element={<ImportRecipePage key="pdf" mode="pdf" />} />
          <Route path="/recipes/new" element={<h1>By hand</h1>} />
          <Route path="/recipes/:id" element={<h1>Detail</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const renderPaste = () => renderPage(new QueryClient(), '/recipes/import/paste');
const renderPdf = () => renderPage(new QueryClient(), '/recipes/import/pdf');

async function fetchLink(link = 'https://example.com/lentil-soup?utm_source=pin') {
  fireEvent.change(screen.getByLabelText('Recipe link'), { target: { value: link } });
  fireEvent.click(screen.getByRole('button', { name: 'Get recipe' }));
}

test('import a link, review the prefilled form, save with import fields, then copy the image', async () => {
  renderPage();
  await fetchLink();

  const title = (await screen.findByLabelText('Title')) as HTMLInputElement;
  expect(title.value).toBe('Lentil Soup');
  expect((screen.getByLabelText('Servings') as HTMLInputElement).value).toBe('4');
  expect((screen.getByLabelText('Ingredients') as HTMLTextAreaElement).value).toBe(
    '1 cup lentils\n4 cups stock',
  );
  // The save control comes before the ingredients: no scrolling to save an import.
  expect(
    screen
      .getByRole('button', { name: 'Save recipe' })
      .compareDocumentPosition(screen.getByLabelText('Ingredients')) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(screen.getByText('example.com')).toBeTruthy();
  // Dedupe looks up both the link as typed and the final URL.
  expect(api.findExistingRecipe).toHaveBeenCalledWith('h1', ['example.com/lentil-soup']);
  // Structured cuisine feeds tag detection.
  expect(
    (await screen.findByRole('button', { name: 'American' })).getAttribute('aria-pressed'),
  ).toBe('true');

  fireEvent.change(title, { target: { value: 'Weeknight Lentil Soup' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  await screen.findByRole('heading', { name: 'Detail' });

  const [fn, args] = rpc.mock.calls[0]!;
  expect(fn).toBe('save_recipe_version');
  expect(args).toMatchObject({
    p_kind: 'original',
    p_household_id: 'h1',
    p_version: {
      title: 'Weeknight Lentil Soup',
      servings: 4,
      prep_minutes: 10,
      cook_minutes: 30,
      notes: 'Add the lemon last.',
    },
    p_recipe: {
      source_url: 'https://www.example.com/lentil-soup/',
      source_url_normalized: 'example.com/lentil-soup',
      source_domain: 'example.com',
      image_source_url: 'https://cdn.example.com/soup.jpg',
      import_snapshot: { '@type': 'Recipe', name: 'Lentil Soup' },
    },
  });
  expect(args.p_ingredients).toHaveLength(2);
  expect(copyRecipeImage).toHaveBeenCalledWith({
    householdId: 'h1',
    recipeId: 'r1',
    imageUrl: 'https://cdn.example.com/soup.jpg',
  });
});

test('a page giving both amounts saves the ones the importing user reads in', async () => {
  // recipetineats.com and friends print metric and US side by side (spec 4.7).
  units.system = 'metric';
  api.importRecipe.mockResolvedValue({
    ...imported,
    recipes: [
      { ...imported.recipes[0]!, ingredients: ['500 g / 1 lb beef', '1 cup / 250ml stock'] },
    ],
  });
  renderPage();
  await fetchLink();

  fireEvent.click(await screen.findByRole('button', { name: 'Save recipe' }));
  await screen.findByRole('heading', { name: 'Detail' });

  expect(rpc.mock.calls[0]![1].p_ingredients).toMatchObject([
    { quantity: 500, unit: 'g', name: 'beef' },
    { quantity: 250, unit: 'ml', name: 'stock' },
  ]);
});

test('the same page saves US amounts for a US reader', async () => {
  api.importRecipe.mockResolvedValue({
    ...imported,
    recipes: [
      { ...imported.recipes[0]!, ingredients: ['500 g / 1 lb beef', '1 cup / 250ml stock'] },
    ],
  });
  renderPage();
  await fetchLink();

  fireEvent.click(await screen.findByRole('button', { name: 'Save recipe' }));
  await screen.findByRole('heading', { name: 'Detail' });

  expect(rpc.mock.calls[0]![1].p_ingredients).toMatchObject([
    { quantity: 1, unit: 'lb', name: 'beef' },
    { quantity: 1, unit: 'cup', name: 'stock' },
  ]);
});

test('the setting arriving after the form re-reads the amounts', async () => {
  // user_settings is a fetch, so the first parse can run before the answer lands.
  units.pending = true;
  units.system = 'metric';
  api.importRecipe.mockResolvedValue({
    ...imported,
    recipes: [{ ...imported.recipes[0]!, ingredients: ['500 g / 1 lb beef'] }],
  });
  renderPage();
  await fetchLink();
  const title = await screen.findByLabelText('Title');
  const amount = () =>
    (screen.getByLabelText('Quantity for 500 g / 1 lb beef') as HTMLInputElement).value;
  // Parsed as US while the setting was still unknown.
  expect(amount()).toBe('1');

  units.pending = false;
  fireEvent.change(title, { target: { value: 'Beef' } });

  expect(amount()).toBe('500');
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  await screen.findByRole('heading', { name: 'Detail' });
  expect(rpc.mock.calls[0]![1].p_ingredients).toMatchObject([
    { quantity: 500, unit: 'g', name: 'beef' },
  ]);
});

test('"No image" saves without copying one', async () => {
  renderPage();
  await fetchLink();
  fireEvent.click(await screen.findByRole('button', { name: 'No image' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  await screen.findByRole('heading', { name: 'Detail' });
  expect(rpc.mock.calls[0]![1].p_recipe.image_source_url).toBeNull();
  expect(copyRecipeImage).not.toHaveBeenCalled();
});

test('a link already in the library offers Open existing or Re-import', async () => {
  api.findExistingRecipe.mockResolvedValue({ id: 'r9', title: 'Old Lentil Soup' });
  renderPage();
  await fetchLink();

  expect((await screen.findByRole('link', { name: 'Open existing' })).getAttribute('href')).toBe(
    '/recipes/r9',
  );
  expect(screen.queryByLabelText('Title')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Re-import' }));
  expect(await screen.findByText(/Your household's version is kept/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Replace original' }));
  await screen.findByRole('heading', { name: 'Detail' });

  expect(rpc).not.toHaveBeenCalled();
  expect(api.reimportRecipe).toHaveBeenCalledWith(
    expect.objectContaining({
      recipeId: 'r9',
      version: expect.objectContaining({ title: 'Lentil Soup' }),
      recipe: expect.objectContaining({ source_url: 'https://www.example.com/lentil-soup/' }),
    }),
  );
  expect(copyRecipeImage).toHaveBeenCalledWith(expect.objectContaining({ recipeId: 'r9' }));
});

test('a site that refuses the request says so and offers pasting or manual entry', async () => {
  api.importRecipe.mockRejectedValue(new FunctionError(502, 'http_error', 403));
  renderPage();
  await fetchLink();
  const message = await screen.findByText(
    'The site refused the request. Paste the recipe text instead, or add it by hand.',
  );
  const box = message.closest('[role="status"]') as HTMLElement;
  expect(within(box).getByRole('link', { name: 'Add by hand' }).getAttribute('href')).toBe(
    '/recipes/new',
  );
  expect(within(box).getByRole('button', { name: 'Paste the recipe instead' })).toBeTruthy();
});

test('a session error offers no paste: pasting cannot fix it', async () => {
  api.importRecipe.mockRejectedValue(new FunctionError(401, 'no_session'));
  renderPage();
  await fetchLink();
  await screen.findByText('Your session expired. Sign in again.');
  expect(screen.queryByRole('button', { name: 'Paste the recipe instead' })).toBeNull();
});

async function pasteText(text = 'Lentil Soup\nIngredients\n1 cup lentils\n4 cups stock') {
  fireEvent.change(screen.getByLabelText('Recipe text'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Get recipe' }));
}

describe('pasting the recipe text (#99)', () => {
  test('from a refusal: the link carries over, the preview reads the paste, and it saves with that source', async () => {
    api.importRecipe.mockRejectedValue(new FunctionError(502, 'http_error', 403));
    api.importText.mockResolvedValue({
      url: 'https://example.com/lentil-soup',
      recipes: [pastedRecipe],
    });
    renderPage();
    await fetchLink('https://example.com/lentil-soup');
    fireEvent.click(await screen.findByRole('button', { name: 'Paste the recipe instead' }));

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('From pasted text');
    expect((screen.getByLabelText('Source link (optional)') as HTMLInputElement).value).toBe(
      'https://example.com/lentil-soup',
    );
    // The refusal is gone once the paste form is up.
    expect(screen.queryByText(/site refused/)).toBeNull();

    await pasteText();
    expect(api.importText).toHaveBeenCalledWith(
      'Lentil Soup\nIngredients\n1 cup lentils\n4 cups stock',
      'https://example.com/lentil-soup',
    );
    expect(((await screen.findByLabelText('Title')) as HTMLInputElement).value).toBe('Lentil Soup');
    expect((screen.getByLabelText('Ingredients') as HTMLTextAreaElement).value).toBe(
      '1 cup lentils\n4 cups stock',
    );
    expect(
      screen.getByText('The recipe was read from the pasted text. Check every field.'),
    ).toBeTruthy();
    expect(api.findExistingRecipe).toHaveBeenCalledWith('h1', ['example.com/lentil-soup']);
    // No image preview: the paste path contacts no outside site.
    expect(api.postFunction).not.toHaveBeenCalled();
    expect(screen.getByText('No image. Add a photo later.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
    await screen.findByRole('heading', { name: 'Detail' });
    expect(rpc.mock.calls[0]![1]).toMatchObject({
      p_recipe: {
        source_url: 'https://example.com/lentil-soup',
        source_url_normalized: 'example.com/lentil-soup',
        source_domain: 'example.com',
        image_source_url: null,
        import_snapshot: pastedRecipe.snapshot,
      },
    });
    expect(copyRecipeImage).not.toHaveBeenCalled();
  });

  test('from the import screen with no link: saves with no source', async () => {
    renderPaste();
    await pasteText();
    expect(api.importText).toHaveBeenCalledWith(expect.any(String), null);
    fireEvent.click(await screen.findByRole('button', { name: 'Save recipe' }));
    await screen.findByRole('heading', { name: 'Detail' });
    expect(rpc.mock.calls[0]![1].p_recipe).toMatchObject({
      source_url: null,
      source_url_normalized: null,
      source_domain: null,
    });
    expect(screen.queryByText('example.com')).toBeNull();
  });

  test('a source link already in the library offers Open existing or Re-import', async () => {
    api.importText.mockResolvedValue({
      url: 'https://example.com/lentil-soup',
      recipes: [pastedRecipe],
    });
    api.findExistingRecipe.mockResolvedValue({ id: 'r9', title: 'Old Lentil Soup' });
    renderPaste();
    fireEvent.change(screen.getByLabelText('Source link (optional)'), {
      target: { value: 'https://example.com/lentil-soup' },
    });
    await pasteText();
    expect(await screen.findByRole('link', { name: 'Open existing' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Re-import' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace original' }));
    await screen.findByRole('heading', { name: 'Detail' });
    expect(api.reimportRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        recipeId: 'r9',
        recipe: expect.objectContaining({ source_url: 'https://example.com/lentil-soup' }),
      }),
    );
  });

  test('text with no recipe in it says so, offers Add by hand, and shows no form', async () => {
    api.importText.mockResolvedValue({
      url: null,
      recipes: [{ ...pastedRecipe, confidence: 'none', source: 'none', ingredients: [] }],
    });
    renderPaste();
    await pasteText('Just a story.');
    const message = await screen.findByText(/No recipe was found in that text\./);
    const box = message.closest('[role="status"]') as HTMLElement;
    expect(within(box).getByRole('link', { name: 'Add by hand' })).toBeTruthy();
    expect(screen.queryByLabelText('Title')).toBeNull();
  });

  test('nothing found with a link already in the library offers no Re-import with nothing to re-import', async () => {
    api.importText.mockResolvedValue({
      url: 'https://example.com/lentil-soup',
      recipes: [{ ...pastedRecipe, confidence: 'none', source: 'none', ingredients: [] }],
    });
    api.findExistingRecipe.mockResolvedValue({ id: 'r9', title: 'Old Lentil Soup' });
    renderPaste();
    fireEvent.change(screen.getByLabelText('Source link (optional)'), {
      target: { value: 'https://example.com/lentil-soup' },
    });
    await pasteText('Just a story.');
    await screen.findByText(/No recipe was found in that text\./);
    expect(screen.queryByRole('button', { name: 'Re-import' })).toBeNull();
  });

  test('the paste page opens on its own, with the text box ready to paste into (#120)', () => {
    renderPaste();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('From pasted text');
    expect(document.activeElement).toBe(screen.getByLabelText('Recipe text'));
    expect((screen.getByLabelText('Source link (optional)') as HTMLInputElement).value).toBe('');
  });

  test('a source link that is not a web link blocks Get recipe and says why', async () => {
    renderPaste();
    fireEvent.change(screen.getByLabelText('Recipe text'), { target: { value: 'Soup' } });
    fireEvent.change(screen.getByLabelText('Source link (optional)'), {
      target: { value: 'not a link' },
    });
    expect(screen.getByText('That does not look like a web link.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Get recipe' }).hasAttribute('disabled')).toBe(true);
  });

  test('pasting again re-reads the form with the new text', async () => {
    renderPaste();
    await pasteText();
    await screen.findByLabelText('Title');
    api.importText.mockResolvedValue({
      url: null,
      recipes: [{ ...pastedRecipe, title: 'Bean Soup' }],
    });
    await pasteText('Bean Soup\nIngredients\n1 cup beans');
    await waitFor(() =>
      expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Bean Soup'),
    );
  });

  test('Back from the paste page reached from a refusal goes to Recipes, not the link page (#120)', async () => {
    api.importRecipe.mockRejectedValue(new FunctionError(502, 'http_error', 403));
    renderPage();
    await fetchLink('https://example.com/lentil-soup');
    fireEvent.click(await screen.findByRole('button', { name: 'Paste the recipe instead' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('From pasted text');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Recipes');
  });

  test('moving between import pages adds no history: Back goes to Recipes (#120)', () => {
    renderPaste();
    fireEvent.click(screen.getByRole('button', { name: 'Import from a link instead' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('From a link');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Recipes');
  });

  test('Import from a link instead waits while the text is being read', async () => {
    api.importText.mockReturnValue(new Promise(() => {}));
    renderPaste();
    await pasteText();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Import from a link instead' }).hasAttribute('disabled'),
      ).toBe(true),
    );
  });

  test('back to a link from the paste form', async () => {
    renderPaste();
    fireEvent.click(screen.getByRole('button', { name: 'Import from a link instead' }));
    expect(screen.getByLabelText('Recipe link')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('From a link');
  });
});

describe('uploading a PDF (#102)', () => {
  const pdf = (name = 'grandma_soup.pdf', type = 'application/pdf') =>
    new File(['%PDF-1.4'], name, { type });

  async function choosePdf(file = pdf()) {
    fireEvent.change(screen.getByTestId('pdf-input'), { target: { files: [file] } });
  }

  async function getRecipe() {
    const button = screen.getByRole('button', { name: 'Get recipe' });
    await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
    fireEvent.click(button);
  }

  test('the PDF page has its own route and loads the reader; the link and paste pages never do (#120)', async () => {
    renderPage();
    expect(screen.queryByRole('button', { name: 'Upload a PDF' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Paste recipe text' })).toBeNull();
    expect(screen.queryByTestId('pdf-input')).toBeNull();
    cleanup();
    renderPaste();
    expect(screen.queryByTestId('pdf-input')).toBeNull();
    cleanup();
    expect(pdfReader.loads).toBe(0);

    renderPdf();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('From a PDF');
    const choose = screen.getByRole('button', { name: 'Choose a PDF' });
    expect(choose.className).toContain('h-[52px]');
    await waitFor(() => expect(pdfReader.loads).toBeGreaterThan(0));
    expect(screen.getByRole('button', { name: 'Get recipe' }).hasAttribute('disabled')).toBe(true);
  });

  test('the PDF page opens no picker by itself: a tap on Choose a PDF does', () => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click');
    renderPdf();
    expect(click).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a PDF' }));
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  test('a PDF with text: the preview reads it, titled from the PDF, with no image, and only the text is sent', async () => {
    renderPdf();
    await choosePdf();
    expect(await screen.findByText('grandma_soup.pdf')).toBeTruthy();
    await getRecipe();

    expect(api.importText).toHaveBeenCalledWith(pdfText, null);
    expect(((await screen.findByLabelText('Title')) as HTMLInputElement).value).toBe(
      'Grandma Soup',
    );
    expect((screen.getByLabelText('Ingredients') as HTMLTextAreaElement).value).toBe(
      '1 cup lentils\n4 cups stock',
    );
    expect(screen.getByText('The recipe was read from the PDF. Check every field.')).toBeTruthy();
    expect(api.postFunction).not.toHaveBeenCalled();
    expect(api.importRecipe).not.toHaveBeenCalled();
    expect(screen.getByText('No image. Add a photo later.')).toBeTruthy();

    // The title can be changed before saving.
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Soup for Sundays' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
    await screen.findByRole('heading', { name: 'Detail' });
    expect(rpc.mock.calls[0]![1]).toMatchObject({
      p_recipe: {
        source_url: null,
        image_source_url: null,
        import_snapshot: pastedRecipe.snapshot,
      },
      p_version: { title: 'Soup for Sundays' },
    });
  });

  test('with no title in the PDF, the first line of its text; with neither, the file name', async () => {
    pdfReader.readPdf.mockResolvedValue({ text: pdfText, title: null });
    renderPdf();
    await choosePdf();
    await getRecipe();
    expect(((await screen.findByLabelText('Title')) as HTMLInputElement).value).toBe('Lentil Soup');

    api.importText.mockResolvedValue({ url: null, recipes: [{ ...pastedRecipe, title: null }] });
    await choosePdf(pdf('Mom_s_chili.pdf'));
    await getRecipe();
    await waitFor(() =>
      expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Mom s chili'),
    );
  });

  test('a source link with the PDF dedupes against the library', async () => {
    api.importText.mockResolvedValue({
      url: 'https://example.com/lentil-soup',
      recipes: [pastedRecipe],
    });
    api.findExistingRecipe.mockResolvedValue({ id: 'r9', title: 'Old Lentil Soup' });
    renderPdf();
    await choosePdf();
    fireEvent.change(screen.getByLabelText('Source link (optional)'), {
      target: { value: 'https://example.com/lentil-soup' },
    });
    await getRecipe();
    expect(api.importText).toHaveBeenCalledWith(pdfText, 'https://example.com/lentil-soup');
    expect(await screen.findByRole('link', { name: 'Open existing' })).toBeTruthy();
    expect(api.findExistingRecipe).toHaveBeenCalledWith('h1', ['example.com/lentil-soup']);
  });

  test('a PDF with no readable text says so, offers Add by hand, and sends nothing', async () => {
    pdfReader.readPdf.mockRejectedValue(new PdfError('no_text'));
    renderPdf();
    await choosePdf();
    const message = await screen.findByText('This PDF has no readable text. Try Add by hand.');
    const box = message.closest('[role="status"]') as HTMLElement;
    expect(within(box).getByRole('link', { name: 'Add by hand' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Get recipe' }).hasAttribute('disabled')).toBe(true);
    expect(api.importText).not.toHaveBeenCalled();
  });

  test.each([
    ['too_many_pages', 'That PDF has more than 30 pages.'],
    ['password', 'That PDF is locked with a password.'],
    ['damaged', 'That PDF could not be read. It may be damaged.'],
  ] as const)(
    'a PDF turned away as %s gives one line, and another PDF can be chosen',
    async (code, line) => {
      pdfReader.readPdf.mockRejectedValueOnce(new PdfError(code));
      renderPdf();
      await choosePdf();
      expect(await screen.findByText(line)).toBeTruthy();

      await choosePdf(pdf('another.pdf'));
      await waitFor(() => expect(screen.queryByText(line)).toBeNull());
      await getRecipe();
      expect(await screen.findByLabelText('Title')).toBeTruthy();
    },
  );

  test('with the app’s own client, only the reader’s faults are reported, once', async () => {
    // The app reports every failed mutation (queryClient.ts) unless it says otherwise.
    const reports = (what: string) =>
      vi.mocked(console.error).mock.calls.filter((call) => String(call[0]).includes(what));
    renderPage(createQueryClient(), '/recipes/import/pdf');

    // The person's own file: said on screen, not reported.
    pdfReader.readPdf.mockRejectedValueOnce(new PdfError('no_text'));
    await choosePdf();
    await screen.findByText('This PDF has no readable text. Try Add by hand.');
    pdfReader.readPdf.mockRejectedValueOnce(new PdfError('password'));
    await choosePdf(pdf('locked.pdf'));
    await screen.findByText('That PDF is locked with a password.');
    expect(reports('pdf no_text')).toHaveLength(0);
    expect(reports('pdf password')).toHaveLength(0);

    // A read stopped by choosing another PDF: not reported.
    pdfReader.readPdf.mockImplementationOnce(
      (_file: File, signal: AbortSignal) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    );
    await choosePdf(pdf('slow.pdf'));
    await waitFor(() => expect(pdfReader.readPdf).toHaveBeenCalledTimes(3));
    // Ours: reported, once.
    pdfReader.readPdf.mockRejectedValueOnce(
      new PdfError('damaged', { errorCode: 'E1413', cause: new Error('bad xref') }),
    );
    await choosePdf(pdf('another.pdf'));
    await screen.findByText('That PDF could not be read. It may be damaged.');
    expect(reports('pdf damaged')).toHaveLength(1);
    expect(reports('AbortError')).toHaveLength(0);
  });

  test('a PDF is read with the phone offline: nothing waits for the network', async () => {
    onlineManager.setOnline(false);
    try {
      renderPdf();
      await choosePdf();
      const button = screen.getByRole('button', { name: 'Get recipe' });
      await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
      expect(screen.queryByText(/Reading the PDF/)).toBeNull();
    } finally {
      onlineManager.setOnline(true);
    }
  });

  test('a reader that did not load, as after a new version went live, offers Reload', async () => {
    pdfReader.readPdf.mockRejectedValueOnce(new PdfError('reader_unavailable'));
    const reload = vi.fn();
    const location = vi
      .spyOn(window, 'location', 'get')
      .mockReturnValue({ ...window.location, reload });
    renderPdf();
    await choosePdf();
    const message = await screen.findByText(
      'The PDF reader did not load. Reload the app and try again.',
    );
    const box = message.closest('[role="status"]') as HTMLElement;
    fireEvent.click(within(box).getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalled();
    location.mockRestore();
  });

  test('a PDF that holds several recipes keeps each one’s own title', async () => {
    api.importText.mockResolvedValue({
      url: null,
      recipes: [
        { ...pastedRecipe, title: 'Lentil Soup' },
        { ...pastedRecipe, title: 'Bean Soup' },
      ],
    });
    renderPdf();
    await choosePdf();
    await getRecipe();
    expect(await screen.findByRole('button', { name: 'Lentil Soup' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bean Soup' })).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Lentil Soup');
  });

  test('choosing another PDF stops reading the first', async () => {
    const signals: AbortSignal[] = [];
    pdfReader.readPdf.mockImplementation((_file: File, signal: AbortSignal) => {
      signals.push(signal);
      return new Promise(() => {});
    });
    renderPdf();
    await choosePdf();
    await waitFor(() => expect(signals).toHaveLength(1));
    await choosePdf(pdf('another.pdf'));
    await waitFor(() => expect(signals).toHaveLength(2));
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Import from a link instead' }));
    expect(signals[1]!.aborted).toBe(true);
  });

  test('a PDF that cannot be read shows its error code, and a tap copies it with the version (#115)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    pdfReader.readPdf.mockRejectedValueOnce(
      new PdfError('damaged', { errorCode: 'E1413', cause: new Error('bad font') }),
    );
    renderPdf();
    await choosePdf();
    const message = await screen.findByText('That PDF could not be read. It may be damaged.');
    const box = message.closest('[role="status"]') as HTMLElement;
    const code = within(box).getByRole('button', { name: /Error code E1413/ });
    expect(code.className).toContain('min-h-12');

    fireEvent.click(code);
    await within(box).findByText('· Copied');
    // Our fault, so what pdf.js threw comes along in the copy, never on screen.
    expect(writeText).toHaveBeenCalledWith(`E1413 · ${APP_VERSION} · Error: bad font`);
    expect(screen.queryByText(/bad font/)).toBeNull();
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  test('every PDF error shows a code; a refused copy says so and leaves the code on screen', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('not allowed')) },
      configurable: true,
    });
    pdfReader.readPdf.mockRejectedValueOnce(new PdfError('no_text'));
    renderPdf();
    await choosePdf();
    const code = await screen.findByRole('button', { name: /Error code E1405/ });
    fireEvent.click(code);
    expect(await screen.findByText('· Copy failed')).toBeTruthy();
    // The person's own file: the code and version only.
    expect(vi.mocked(navigator.clipboard.writeText)).toHaveBeenCalledWith(`E1405 · ${APP_VERSION}`);
    expect(screen.getByText('E1405')).toBeTruthy();

    // Not a PDF at all: turned away before the reader, still with a code.
    await choosePdf(pdf('card.jpg', 'image/jpeg'));
    expect(await screen.findByRole('button', { name: /Error code E1401/ })).toBeTruthy();
  });

  test('a file that is not a PDF, or over 20 MB, is turned away before the reader runs', async () => {
    renderPdf();
    await choosePdf(pdf('card.jpg', 'image/jpeg'));
    expect(await screen.findByText('That file is not a PDF.')).toBeTruthy();

    const big = pdf();
    Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 + 1 });
    await choosePdf(big);
    expect(await screen.findByText('That PDF is over 20 MB.')).toBeTruthy();
    expect(pdfReader.readPdf).not.toHaveBeenCalled();
  });

  test('a PDF with no recipe in its text gets the paste message and Add by hand, and no form', async () => {
    api.importText.mockResolvedValue({
      url: null,
      recipes: [{ ...pastedRecipe, confidence: 'none', source: 'none', ingredients: [] }],
    });
    renderPdf();
    await choosePdf();
    await getRecipe();
    const message = await screen.findByText(/No recipe was found in that text\./);
    const box = message.closest('[role="status"]') as HTMLElement;
    expect(within(box).getByRole('link', { name: 'Add by hand' })).toBeTruthy();
    expect(screen.queryByLabelText('Title')).toBeNull();
  });

  test('back to a link from the PDF form drops the chosen PDF', async () => {
    renderPdf();
    await choosePdf();
    await screen.findByText('grandma_soup.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Import from a link instead' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('From a link');
    cleanup();
    renderPdf();
    expect(screen.queryByText('grandma_soup.pdf')).toBeNull();
    expect(screen.getByRole('button', { name: 'Choose a PDF' })).toBeTruthy();
  });
});

test('an image that fails to copy still saves the recipe', async () => {
  copyRecipeImage.mockResolvedValue(null);
  renderPage();
  await fetchLink();
  fireEvent.click(await screen.findByRole('button', { name: 'Save recipe' }));
  await screen.findByRole('heading', { name: 'Detail' });
  await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
});

test('a save that fails names its reason instead of a catch-all', async () => {
  rpc.mockResolvedValue({ data: null, error: Object.assign(new Error('x'), { code: '22023' }) });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  renderPage();
  await fetchLink();
  fireEvent.click(await screen.findByRole('button', { name: 'Save recipe' }));
  await waitFor(() => expect(toastError).toHaveBeenCalled());
  expect(toastError.mock.calls[0]![0]).toContain('ingredients');
});

// #100: in the warning box, a button stretched across the column with its label
// centred, in the box's own white, so on a wide screen it read as stray text.
test('the warning box keeps its buttons left-aligned, sized to their label, and visible', async () => {
  api.importRecipe.mockRejectedValue(new FunctionError(502, 'http_error', 403));
  renderPage();
  await fetchLink();
  const box = await screen.findByRole('status');
  const button = within(box).getByRole('link', { name: 'Add by hand' });
  // The column holding the message and the button does not stretch its children.
  expect(button.closest('[role="status"] > div')!.className).toContain('items-start');
  // A fill that differs from the box's white, in both themes.
  expect(button.className.split(' ')).toContain('bg-sand');
  expect(button.className.split(' ')).not.toContain('bg-surface');
  expect(box.className).toContain('bg-surface');
});

// #100: the same holds for the other warning box with a light button.
test('Re-import in the already-imported box is left-aligned and visible', async () => {
  api.findExistingRecipe.mockResolvedValue({ id: 'r9', title: 'Old Lentil Soup' });
  renderPage();
  await fetchLink();
  const reimport = await screen.findByRole('button', { name: 'Re-import' });
  expect(reimport.className.split(' ')).toContain('bg-sand');
  expect(reimport.className.split(' ')).not.toContain('bg-surface');
  expect(reimport.closest('[role="status"] > div')!.className).toContain('items-start');
});
