import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import type { IngredientRow } from './api';
import type { DetailVersion, RecipeDetail, SaveVersionArgs } from './detailApi';
import { EditRecipePage } from './EditRecipePage';

const save = vi.hoisted(() => vi.fn());
const createTag = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  recipe: null as unknown,
  ingredients: {} as Record<string, unknown[]>,
  unitSystem: 'us',
}));

vi.mock('./detailApi', () => ({
  STALE_SAVE: 'BF409',
  useRecipe: () => ({ data: state.recipe, isPending: false, isError: false }),
  useViewPref: () => ({ data: null, isPending: false }),
  useIngredients: (versionId: string) => ({
    data: state.ingredients[versionId],
    isPending: false,
    isError: false,
  }),
  useSaveVersion: () => ({ mutate: save, isPending: false }),
  // RecipeForm reads the unit system from here to parse dual-amount lines.
  usePlanDefaults: () => ({
    data: { defaultServings: 4, weekStartDow: 0, unitSystem: state.unitSystem },
  }),
}));
vi.mock('./api', () => ({
  useTagVocabulary: () => ({
    data: [
      { id: 't-mexican', family: 'cuisine', slug: 'mexican', label: 'Mexican', synonyms: ['taco'] },
      { id: 't-grill', family: 'dish_type', slug: 'grill', label: 'Grill', synonyms: ['grilled'] },
      { id: 't-soup', family: 'dish_type', slug: 'soup', label: 'Soup', synonyms: [] },
    ],
  }),
  useAliasIndex: () => ({ data: undefined }),
  useCreateTag: () => ({ mutateAsync: createTag }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({ useSession: () => ({ user: { id: 'me' } }) }));

function version(over: Partial<DetailVersion>): DetailVersion {
  return {
    id: 'v-original',
    kind: 'original',
    scope: 'household',
    scope_user_id: null,
    title: 'Grilled Tacos',
    servings: 4,
    prep_minutes: 10,
    cook_minutes: 20,
    instructions: [{ text: 'Grill.' }],
    notes: null,
    is_locked: false,
    created_by: 'me',
    updated_at: '2026-09-01T00:00:00.000Z',
    ...over,
  };
}

const row = (over: Partial<IngredientRow>): IngredientRow => ({
  position: 0,
  section: null,
  raw_text: '',
  quantity: null,
  quantity_max: null,
  unit: null,
  name: '',
  prep_note: null,
  is_optional: false,
  ...over,
});

function recipe(versions: DetailVersion[], over: Partial<RecipeDetail> = {}): RecipeDetail {
  return {
    id: 'r1',
    household_id: 'h1',
    source_url: null,
    source_domain: null,
    image_path: null,
    image_source_url: null,
    import_snapshot: null,
    is_archived: false,
    is_favorite: false,
    tint: 0,
    cooked_count: 0,
    last_cooked_at: null,
    versions,
    tags: [
      {
        tag_id: 't-soup',
        source: 'user',
        is_suppressed: false,
        tag: { id: 't-soup', family: 'dish_type', slug: 'soup', label: 'Soup' },
      },
      {
        tag_id: 't-grill',
        source: 'auto',
        is_suppressed: true,
        tag: { id: 't-grill', family: 'dish_type', slug: 'grill', label: 'Grill' },
      },
    ],
    ...over,
  };
}

beforeEach(() => {
  save.mockReset();
  state.unitSystem = 'us';
  state.ingredients = {
    'v-original': [
      row({
        position: 0,
        section: 'Filling',
        raw_text: '1 lb chicken',
        quantity: 1,
        unit: 'lb',
        name: 'chicken thigh',
      }),
      row({ position: 1, raw_text: '8 tortillas', quantity: 8, name: 'tortilla' }),
    ],
    'v-ours': [
      row({ position: 0, raw_text: '2 lb chicken', quantity: 2, unit: 'lb', name: 'chicken' }),
    ],
  };
});

function renderPage(url = '/recipes/r1/edit') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/recipes/:id/edit" element={<EditRecipePage />} />
          <Route path="/recipes/:id" element={<h1>Detail</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const lastSave = () => save.mock.calls.at(-1)![0] as SaveVersionArgs;

test('own manual original: prefilled, both buttons, Update original guards on its updated_at', async () => {
  state.recipe = recipe([version({})]);
  renderPage();

  expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Grilled Tacos');
  expect((screen.getByLabelText('Ingredients') as HTMLTextAreaElement).value).toBe(
    'Filling:\n1 lb chicken\n8 tortillas',
  );
  // The saved, corrected name is shown, not a re-parse of the raw line.
  expect((screen.getByLabelText('Name for 1 lb chicken') as HTMLInputElement).value).toBe(
    'chicken thigh',
  );
  // Existing tag choices carry over: the user's Soup is on, the removed Grill is off.
  expect(screen.getByRole('button', { name: 'Soup' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'Grill' }).getAttribute('aria-pressed')).toBe('false');

  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Grilled Chicken Tacos' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Update original' }).at(-1)!);

  expect(lastSave()).toMatchObject({
    kind: 'original',
    userId: 'me',
    expectedUpdatedAt: '2026-09-01T00:00:00.000Z',
    values: { title: 'Grilled Chicken Tacos', servings: 4 },
  });
  expect(lastSave().values.ingredients[0]).toMatchObject({
    name: 'chicken thigh',
    section: 'Filling',
  });
  expect(lastSave().tags).toEqual(
    expect.arrayContaining([
      { tag_id: 't-soup', source: 'user', is_suppressed: false },
      { tag_id: 't-grill', source: 'auto', is_suppressed: true },
      { tag_id: 't-mexican', source: 'auto', is_suppressed: false },
    ]),
  );
});

test('a metric reader editing a saved recipe keeps the amounts as saved', () => {
  // The unit choice applies when a page is read, not to a recipe already stored:
  // re-parsing here would rewrite amounts, and corrections, the user never touched.
  state.unitSystem = 'metric';
  state.ingredients = {
    'v-original': [
      row({
        position: 0,
        raw_text: '500 g / 1 lb beef',
        quantity: 1,
        unit: 'lb',
        name: 'ground beef',
      }),
    ],
  };
  state.recipe = recipe([version({})]);
  renderPage();

  expect((screen.getByLabelText('Name for 500 g / 1 lb beef') as HTMLInputElement).value).toBe(
    'ground beef',
  );
  fireEvent.click(screen.getAllByRole('button', { name: 'Update original' }).at(-1)!);
  expect(lastSave().values.ingredients[0]).toMatchObject({
    quantity: 1,
    unit: 'lb',
    name: 'ground beef',
  });
});

test('Save as our version from an original with no variant yet', () => {
  state.recipe = recipe([version({})]);
  renderPage();
  fireEvent.click(screen.getAllByRole('button', { name: 'Save as our version' }).at(-1)!);
  expect(lastSave()).toMatchObject({
    kind: 'variant',
    from: { id: 'v-original' },
    expectedUpdatedAt: null,
  });
});

test('a locked import only offers Save as our version, guarded by the existing variant', () => {
  state.recipe = recipe(
    [
      version({ is_locked: true }),
      version({
        id: 'v-ours',
        kind: 'variant',
        title: 'Our Tacos',
        updated_at: '2026-09-10T00:00:00.000Z',
      }),
    ],
    { source_url: 'https://example.com/tacos' },
  );
  renderPage('/recipes/r1/edit?version=v-original');
  expect(screen.queryByRole('button', { name: 'Update original' })).toBeNull();
  expect(screen.getByText(/The imported original stays as it is/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Save as our version' }));
  expect(lastSave()).toMatchObject({
    kind: 'variant',
    from: { id: 'v-original' },
    expectedUpdatedAt: '2026-09-10T00:00:00.000Z',
  });
});

test('someone else’s manual original only offers a variant', () => {
  state.recipe = recipe([version({ created_by: 'partner' })]);
  renderPage();
  expect(screen.queryByRole('button', { name: 'Update original' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Save as our version' })).toBeTruthy();
});

test('?version= opens the variant being viewed', () => {
  state.recipe = recipe([
    version({}),
    version({ id: 'v-ours', kind: 'variant', title: 'Our Tacos' }),
  ]);
  renderPage('/recipes/r1/edit?version=v-ours');
  expect(screen.getByText('Editing our version')).toBeTruthy();
  expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Our Tacos');
  expect((screen.getByLabelText('Ingredients') as HTMLTextAreaElement).value).toBe('2 lb chicken');
});

test('success returns to the detail page; a stale save explains itself', async () => {
  state.recipe = recipe([version({})]);
  renderPage();
  save.mockImplementationOnce((_args, { onError }) =>
    onError(Object.assign(new Error('someone else saved first'), { code: 'BF409' })),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fireEvent.click(screen.getAllByRole('button', { name: 'Update original' }).at(-1)!);
  expect(screen.queryByRole('heading', { name: 'Detail' })).toBeNull();

  save.mockImplementationOnce((_args, { onSuccess }) => onSuccess());
  fireEvent.click(screen.getAllByRole('button', { name: 'Update original' }).at(-1)!);
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Detail' })).toBeTruthy());
});

test('a new Other tag is created in the household, turned on, and saved as a user tag', async () => {
  state.recipe = recipe([version({})]);
  createTag.mockReset().mockResolvedValue({
    id: 't-date',
    family: 'other',
    slug: 'date-night',
    label: 'Date night',
    synonyms: [],
  });
  renderPage();
  const input = screen.getByLabelText('New tag');
  fireEvent.change(input, { target: { value: 'Date night' } });
  fireEvent.keyDown(input, { key: 'Enter' });

  await waitFor(() =>
    expect(createTag).toHaveBeenCalledWith({ householdId: 'h1', label: 'Date night' }),
  );
  // Enter in the tag field did not submit the recipe.
  expect(save).not.toHaveBeenCalled();
  await waitFor(() => expect((input as HTMLInputElement).value).toBe(''));

  fireEvent.click(screen.getAllByRole('button', { name: 'Update original' }).at(-1)!);
  expect(lastSave().tags).toContainEqual({
    tag_id: 't-date',
    source: 'user',
    is_suppressed: false,
  });
});

test('typing a tag that already exists selects it instead of making a copy', async () => {
  state.recipe = recipe([version({ title: 'Soup' })]);
  createTag.mockReset();
  renderPage();
  fireEvent.change(screen.getByLabelText('New tag'), { target: { value: 'grill' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Grill' }).getAttribute('aria-pressed')).toBe('true'),
  );
  expect(createTag).not.toHaveBeenCalled();
});

test('the top bar and the bottom row run the same action per button', () => {
  state.recipe = recipe([version({})]);
  renderPage();
  const updates = screen.getAllByRole('button', { name: 'Update original' });
  const ours = screen.getAllByRole('button', { name: 'Save as our version' });
  // The primary is on top and again in the bottom row; the second action is bottom only.
  expect(updates).toHaveLength(2);
  expect(ours).toHaveLength(1);
  fireEvent.click(updates[0]!);
  expect(lastSave().kind).toBe('original');
  fireEvent.click(ours[0]!);
  expect(lastSave().kind).toBe('variant');
});
