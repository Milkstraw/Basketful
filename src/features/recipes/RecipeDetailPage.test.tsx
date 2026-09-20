import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import type { IngredientRow } from './api';
import type { RecipeDetail } from './detailApi';
import { RecipeDetailPage } from './RecipeDetailPage';

const mutations = vi.hoisted(() => ({
  setPref: vi.fn(),
  setArchived: vi.fn(),
  redetect: vi.fn(),
  addToWeek: vi.fn(),
  deleteVariant: vi.fn(),
  setTint: vi.fn(),
  addCurated: vi.fn(),
}));
const state = vi.hoisted(() => ({
  recipe: null as unknown,
  pref: null as string | null,
  ingredients: [] as unknown[],
}));

vi.mock('./detailApi', () => ({
  recipeKey: (id: string) => ['recipes', id],
  useRecipe: () => ({ data: state.recipe, isPending: false, isError: false }),
  useViewPref: () => ({ data: state.pref, isPending: false }),
  useIngredients: () => ({ data: state.ingredients, isPending: false }),
  usePlanDefaults: () => ({ data: { defaultServings: 4, weekStartDow: 0 } }),
  useSetViewPref: () => ({ mutate: mutations.setPref }),
  useSetArchived: () => ({ mutate: mutations.setArchived }),
  useRedetectTags: () => ({ mutate: mutations.redetect, isPending: false }),
  useAddToWeek: () => ({ mutate: mutations.addToWeek, isPending: false }),
  useDeleteVariant: () => ({ mutate: mutations.deleteVariant, isPending: false }),
  useSetTint: () => ({ mutate: mutations.setTint, isPending: false }),
  useAddCuratedRecipe: () => ({ mutate: mutations.addCurated, isPending: false }),
}));
vi.mock('./api', () => ({ useTagVocabulary: () => ({ data: [] }) }));
vi.mock('@/features/plans/api', () => ({
  usePlan: () => ({ data: null, isPending: false }),
}));
vi.mock('./images', () => ({
  useSignedImageUrl: (path: string | null) => ({
    data: path ? `https://signed/${path}` : undefined,
  }),
  copyRecipeImage: vi.fn(),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useSession: () => ({ user: { id: 'me' } }),
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

const version = (over: Partial<RecipeDetail['versions'][number]>) => ({
  id: 'v-original',
  kind: 'original' as const,
  scope: 'household' as const,
  scope_user_id: null,
  title: 'Grilled Chicken Tacos',
  servings: 2,
  prep_minutes: 15,
  cook_minutes: 20,
  instructions: [{ section: 'Marinade', text: 'Mix everything.' }, { text: 'Grill.' }],
  notes: null,
  is_locked: true,
  created_by: 'me',
  updated_at: '2026-09-01T00:00:00Z',
  ...over,
});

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

beforeEach(() => {
  Object.values(mutations).forEach((m) => m.mockReset());
  state.pref = null;
  state.recipe = {
    id: 'r1',
    household_id: 'h1',
    source_url: 'https://www.seriouseats.com/tacos',
    source_domain: 'seriouseats.com',
    image_path: 'h1/r1.jpg',
    image_source_url: 'https://cdn/x.jpg',
    import_snapshot: null,
    is_archived: false,
    is_favorite: false,
    tint: 0,
    cooked_count: 6,
    last_cooked_at: '2026-08-30T18:00:00Z',
    versions: [version({})],
    tags: [
      {
        tag_id: 't1',
        source: 'auto',
        is_suppressed: false,
        tag: { id: 't1', family: 'cuisine', slug: 'mexican', label: 'Mexican' },
      },
      {
        tag_id: 't2',
        source: 'auto',
        is_suppressed: true,
        tag: { id: 't2', family: 'dish_type', slug: 'grill', label: 'Grill' },
      },
      {
        tag_id: 't3',
        source: 'auto',
        is_suppressed: false,
        tag: { id: 't3', family: 'diet', slug: 'dairy-free', label: 'Dairy-free' },
      },
    ],
  } satisfies RecipeDetail;
  state.ingredients = [
    row({
      position: 0,
      section: 'For the marinade',
      quantity: 1,
      unit: 'lb',
      name: 'chicken thigh',
    }),
    row({
      position: 1,
      section: 'For the marinade',
      quantity: 0.5,
      unit: 'cup',
      name: 'lime juice',
    }),
    row({ position: 2, section: 'For serving', quantity: 4, name: 'tortilla', is_optional: true }),
  ];
});

function renderPage(url = '/recipes/r1') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/recipes/:id" element={<RecipeDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('shows the recipe: image, cooked stats, source link, tags, sections, steps', () => {
  renderPage();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Grilled Chicken Tacos');
  expect(screen.getByText(/^Cooked 6 times · last Aug 3\d$/)).toBeTruthy();
  expect(document.querySelector('img')?.getAttribute('src')).toBe('https://signed/h1/r1.jpg');

  // Spec 4.3 source link: domain label, new tab, no opener.
  const source = screen.getByRole('link', { name: /seriouseats\.com/ });
  expect(source.getAttribute('href')).toBe('https://www.seriouseats.com/tacos');
  expect(source.getAttribute('target')).toBe('_blank');
  expect(source.getAttribute('rel')).toBe('noopener noreferrer');

  // Suppressed tags are hidden; an unconfirmed diet tag says auto.
  const tags = within(screen.getByRole('list', { name: 'Tags' }));
  expect(tags.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'Mexican',
    'Dairy-free · auto',
  ]);

  expect(screen.getByText('For the marinade')).toBeTruthy();
  expect(screen.getByText('For serving')).toBeTruthy();
  expect(screen.getByText('optional')).toBeTruthy();
  expect(screen.getByText('Marinade')).toBeTruthy();
  expect(screen.getByText('35 min')).toBeTruthy();
});

test('a manual recipe has no source link', () => {
  state.recipe = { ...(state.recipe as RecipeDetail), source_url: null, source_domain: null };
  renderPage();
  expect(document.querySelector('a[target="_blank"]')).toBeNull();
});

test('servings default to the household default and scale the amounts', () => {
  renderPage();
  // Recipe makes 2, household default 4: everything doubles.
  expect(screen.getByText('Recipe makes 2')).toBeTruthy();
  expect(screen.getByText('2 lb')).toBeTruthy();
  expect(screen.getByText('1 cup')).toBeTruthy();

  // Two taps in the same tick both count.
  const fewer = screen.getByRole('button', { name: 'Fewer servings' });
  act(() => {
    fewer.click();
    fewer.click();
  });
  expect(screen.getByText('1 lb')).toBeTruthy();
  expect(screen.getByText('½ cup')).toBeTruthy();
  expect(screen.queryByText('Recipe makes 2')).toBeNull();
});

test('Add to this week picks a day in the sheet and sends the derived multiplier', () => {
  vi.useFakeTimers({ now: new Date(2026, 8, 16, 12), toFake: ['Date'] });
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: 'More servings' })); // 5 of a recipe making 2
  fireEvent.click(screen.getByRole('button', { name: 'Add to this week' }));
  fireEvent.click(screen.getByRole('button', { name: /^THU 17/ }));
  vi.useRealTimers();
  expect(mutations.addToWeek).toHaveBeenCalledWith(
    { recipeId: 'r1', versionId: 'v-original', weekStart: '2026-09-13', multiplier: 2.5, day: 4 },
    expect.anything(),
  );
});

test('picker mode adds straight to the day the plan asked for', () => {
  renderPage('/recipes/r1?week=2026-09-20&day=u');
  fireEvent.click(screen.getByRole('button', { name: 'Add to Unscheduled' }));
  expect(mutations.addToWeek).toHaveBeenCalledWith(
    { recipeId: 'r1', versionId: 'v-original', weekStart: '2026-09-20', multiplier: 2, day: null },
    expect.anything(),
  );
});

test('version switcher: defaults to our version, switching saves the preference', () => {
  (state.recipe as RecipeDetail).versions.push(
    version({ id: 'v-ours', kind: 'variant', title: 'Our Tacos', is_locked: false }),
  );
  renderPage();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Our Tacos');
  expect(screen.getByRole('radio', { name: 'Our version' }).getAttribute('aria-checked')).toBe(
    'true',
  );

  fireEvent.click(screen.getByRole('radio', { name: 'Original' }));
  expect(mutations.setPref).toHaveBeenCalledWith({ userId: 'me', versionId: 'v-original' });
});

test('?version= overrides the saved preference without writing it', () => {
  (state.recipe as RecipeDetail).versions.push(
    version({ id: 'v-ours', kind: 'variant', title: 'Our Tacos' }),
  );
  state.pref = 'v-ours';
  renderPage('/recipes/r1?version=v-original');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Grilled Chicken Tacos');
  expect(mutations.setPref).not.toHaveBeenCalled();
});

test('a Basketful recipe is read-only and offers Add to our library, which opens the copy', () => {
  state.recipe = {
    ...(state.recipe as RecipeDetail),
    household_id: null,
    source_url: null,
    source_domain: null,
    image_path: null,
    image_source_url: null,
    cooked_count: 0,
    last_cooked_at: null,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/recipes/r1']}>
        <Routes>
          <Route path="/recipes/:id" element={<RecipeDetailPage />} />
          <Route path="/recipes/copy-1" element={<p>the copy</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByText('Basketful recipe')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Add to this week' })).toBeNull();
  expect(screen.queryByRole('link', { name: /^Edit/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Cook mode' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Add to our library' }));
  expect(mutations.addCurated).toHaveBeenCalledWith(
    { recipeId: 'r1', householdId: 'h1' },
    expect.anything(),
  );
  act(() => mutations.addCurated.mock.calls[0]![1].onSuccess('copy-1'));
  expect(screen.getByText('the copy')).toBeTruthy();
});

test('a recipe that is not visible says so', () => {
  state.recipe = null;
  renderPage();
  expect(screen.getByText('This recipe is not in your library.')).toBeTruthy();
});

test('an import whose image copy failed offers Retry image', () => {
  state.recipe = { ...(state.recipe as RecipeDetail), image_path: null };
  renderPage();
  expect(screen.getByRole('button', { name: 'Retry image' })).toBeTruthy();
});

test('Archive and Re-detect tags from the menu', async () => {
  renderPage();
  const openMenu = () =>
    fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), {
      button: 0,
      ctrlKey: false,
    });
  openMenu();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Archive' }));
  expect(mutations.setArchived).toHaveBeenCalledWith(true, expect.anything());

  openMenu();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Re-detect tags' }));
  expect(mutations.redetect).toHaveBeenCalledWith(
    expect.objectContaining({ ingredientNames: ['chicken thigh', 'lime juice', 'tortilla'] }),
    expect.anything(),
  );
});

test('Edit opens the editor on the version being viewed', () => {
  (state.recipe as RecipeDetail).versions.push(
    version({ id: 'v-ours', kind: 'variant', title: 'Our Tacos' }),
  );
  renderPage();
  expect(screen.getByRole('link', { name: 'Edit our version' }).getAttribute('href')).toBe(
    '/recipes/r1/edit?version=v-ours',
  );
});

test('Delete our version asks first, and only exists on a variant', async () => {
  const openMenu = () =>
    fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), {
      button: 0,
      ctrlKey: false,
    });
  renderPage();
  openMenu();
  await screen.findByRole('menuitem', { name: 'Archive' });
  expect(screen.queryByRole('menuitem', { name: /Delete/ })).toBeNull();
  cleanup();

  (state.recipe as RecipeDetail).versions.push(
    version({ id: 'v-ours', kind: 'variant', title: 'Our Tacos' }),
  );
  renderPage();
  openMenu();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete our version' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete our version?' });
  expect(mutations.deleteVariant).not.toHaveBeenCalled();

  fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
  expect(mutations.deleteVariant).not.toHaveBeenCalled();

  openMenu();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete our version' }));
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
  );
  expect(mutations.deleteVariant).toHaveBeenCalledWith('v-ours', expect.anything());
});

test('Card color: the sheet shows the six colors with the current one checked, and saves a tap', async () => {
  (state.recipe as RecipeDetail).tint = 2;
  renderPage();
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), {
    button: 0,
    ctrlKey: false,
  });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Card color' }));
  const group = await screen.findByRole('radiogroup', { name: 'Card color' });
  const swatches = within(group).getAllByRole('radio');
  expect(swatches.map((s) => s.textContent)).toEqual([
    'Lavender',
    'Yellow',
    'Sage',
    'Blush',
    'Lilac',
    'Coral',
  ]);
  expect(within(group).getByRole('radio', { name: 'Sage' }).getAttribute('aria-checked')).toBe(
    'true',
  );
  fireEvent.click(within(group).getByRole('radio', { name: 'Coral' }));
  expect(mutations.setTint).toHaveBeenCalledWith(5, expect.anything());
});

test('arriving from the add screen puts the Add button above the ingredients; otherwise it stays below', () => {
  const above = () => {
    const add = screen.getByRole('button', { name: /^Add to / });
    return !!(
      add.compareDocumentPosition(screen.getByRole('heading', { name: 'Ingredients' })) &
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  };
  renderPage('/recipes/r1?week=2026-09-20&day=u');
  expect(above()).toBe(true);
  cleanup();
  renderPage('/recipes/r1');
  expect(above()).toBe(false);
});
