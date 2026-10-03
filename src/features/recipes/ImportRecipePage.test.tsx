import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import { ImportRecipePage } from './ImportRecipePage';
import { FunctionError, type ImportResult } from './importApi';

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
  findExistingRecipe: vi.fn(),
  reimportRecipe: vi.fn(),
  postFunction: vi.fn(),
}));
vi.mock('./importApi', async (original) => ({
  ...(await original<typeof import('./importApi')>()),
  ...api,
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

beforeEach(() => {
  units.system = 'us';
  units.pending = false;
  rpc.mockReset().mockResolvedValue({
    data: [{ recipe_id: 'r1', version_id: 'v1', version_updated_at: 'now' }],
    error: null,
  });
  api.importRecipe.mockReset().mockResolvedValue(imported);
  api.findExistingRecipe.mockReset().mockResolvedValue(null);
  api.reimportRecipe.mockReset().mockResolvedValue(undefined);
  // The image preview: a failed load shows the placeholder, which is fine here.
  api.postFunction.mockReset().mockRejectedValue(new FunctionError(502, 'http_error', 403));
  copyRecipeImage.mockReset().mockResolvedValue('h1/r1.jpg');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/recipes/import']}>
        <Routes>
          <Route path="/recipes/import" element={<ImportRecipePage />} />
          <Route path="/recipes/:id" element={<h1>Detail</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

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

test('a site that refuses the request says so and offers manual entry', async () => {
  api.importRecipe.mockRejectedValue(new FunctionError(502, 'http_error', 403));
  renderPage();
  await fetchLink();
  expect(
    await screen.findByText('The site refused the request. Add this recipe by hand.'),
  ).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Add by hand' }).getAttribute('href')).toBe(
    '/recipes/new',
  );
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
  expect(button.parentElement!.className).toContain('items-start');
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
