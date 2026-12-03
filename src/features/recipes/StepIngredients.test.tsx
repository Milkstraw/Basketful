// #74: the step ingredient lists on the recipe page and in Cook mode, and the
// "Also needed" line. The matching itself is tested in lib/ingredients/stepMatch.test.ts.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { IngredientRow } from './api';
import { CookModePage } from './CookModePage';
import type { RecipeDetail } from './detailApi';
import { RecipeDetailPage } from './RecipeDetailPage';

const state = vi.hoisted(() => ({
  recipe: null as unknown,
  ingredients: [] as unknown[],
  instructions: [] as { text: string }[],
  catalog: { data: undefined as unknown[] | undefined, isPending: true, fetchStatus: 'idle' },
}));

vi.mock('./detailApi', () => ({
  recipeKey: (id: string) => ['recipes', id],
  useRecipe: () => ({ data: state.recipe, isPending: false, isError: false }),
  useViewPref: () => ({ data: null, isPending: false }),
  useIngredients: () => ({ data: state.ingredients, isPending: false }),
  usePlanDefaults: () => ({ data: { weekStartDow: 0 } }),
  useSetViewPref: () => ({ mutate: vi.fn() }),
  useSetArchived: () => ({ mutate: vi.fn() }),
  useRedetectTags: () => ({ mutate: vi.fn(), isPending: false }),
  useAddToWeek: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteVariant: () => ({ mutate: vi.fn(), isPending: false }),
  useSetTint: () => ({ mutate: vi.fn(), isPending: false }),
  useAddCuratedRecipe: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('./api', () => ({ useTagVocabulary: () => ({ data: [] }) }));
vi.mock('./libraryApi', () => ({ useSetFavorite: () => ({ mutate: vi.fn() }) }));
vi.mock('@/features/plans/api', () => ({
  usePlan: () => ({ data: null, isPending: false }),
  usePlanCard: () => ({ data: undefined, isPending: true }),
  useUpdatePlanRecipe: () => ({ mutateAsync: vi.fn() }),
  planCardKey: (id: string | null) => ['plans', 'card', id],
}));
vi.mock('./images', () => ({
  useSignedImageUrl: () => ({ data: undefined }),
  copyRecipeImage: vi.fn(),
}));
vi.mock('@/features/settings/catalogApi', () => ({ useCatalog: () => state.catalog }));
// #146: these households have cook mode; the free lock has its own test.
vi.mock('@/features/settings/planApi', () => ({
  useHouseholdPlan: () => ({ isLoading: false, data: null }),
}));
vi.mock('@/lib/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useSession: () => ({ user: { id: 'me' } }),
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

const row = (
  position: number,
  name: string,
  quantity: number | null,
  unit: string | null,
  raw = name,
): IngredientRow => ({
  position,
  section: null,
  raw_text: raw,
  quantity,
  quantity_max: null,
  unit,
  name,
  prep_note: null,
  is_optional: false,
});

const ALL = [
  row(0, 'garlic', 2, 'clove', '2 cloves garlic'),
  row(1, 'soy sauce', 4, 'tbsp', '4 tbsp soy sauce'),
  row(2, 'chicken breast', 1.5, 'lb', '1 ½ lb chicken breasts'),
  row(3, 'salt', null, null),
  row(4, 'nutmeg', 0.25, 'tsp', '¼ tsp nutmeg'),
];
const STEPS = [
  { text: 'Preheat the oven to 400°F.' },
  { text: 'Whisk together the garlic and soy sauce.' },
  { text: 'Add the chicken to the pan and season with salt.' },
  { text: 'Serve the chicken.' },
];

beforeEach(() => {
  state.ingredients = ALL;
  state.instructions = STEPS;
  state.catalog = { data: undefined, isPending: true, fetchStatus: 'idle' };
  state.recipe = {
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
    versions: [
      {
        id: 'v1',
        kind: 'original',
        scope: 'household',
        scope_user_id: null,
        title: 'Garlic chicken',
        servings: 4,
        prep_minutes: 5,
        cook_minutes: 10,
        get instructions() {
          return state.instructions;
        },
        notes: null,
        is_locked: false,
        created_by: 'me',
        updated_at: '2026-09-01T00:00:00Z',
      },
    ],
    tags: [],
  } satisfies RecipeDetail;
});
afterEach(cleanup);

function renderDetail(servings?: number) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: '/recipes/r1', state: { servings } }]}>
        <Routes>
          <Route path="/recipes/:id" element={<RecipeDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
function renderCook(servings = 4) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/recipes/r1/cook?servings=${servings}`]}>
        <Routes>
          <Route path="/recipes/:id/cook" element={<CookModePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The step's `<li>` on the recipe page, found by its text. */
const stepItem = (text: RegExp) => screen.getByText(text).closest('li')!;
const listUnder = (item: HTMLElement) =>
  within(item).queryByRole('list', { name: 'Ingredients for this step' });

describe('the recipe page', () => {
  test('lists what each step uses, with the amount at the first use only', () => {
    renderDetail(4);
    const whisk = listUnder(stepItem(/^Whisk together/))!;
    expect(
      within(whisk)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['2 cloves garlic', '4 tbsp soy sauce']);
    const add = listUnder(stepItem(/^Add the chicken/))!;
    expect(
      within(add)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['1 ½ lb chicken breasts', 'salt']);
    const serve = listUnder(stepItem(/^Serve the chicken/))!;
    expect(
      within(serve)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['chicken breasts']);
  });

  test('amounts are scaled to the servings, as the Ingredients card scales them', () => {
    renderDetail(2);
    const whisk = listUnder(stepItem(/^Whisk together/))!;
    expect(
      within(whisk)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['1 clove garlic', '2 tbsp soy sauce']);
  });

  test('an ingredient with no amount is listed by name, never as 0 or null', () => {
    renderDetail(4);
    const add = listUnder(stepItem(/^Add the chicken/))!;
    expect(add.textContent).toContain('salt');
    expect(add.textContent).not.toMatch(/\b(0|null)\b/);
  });

  test('a step that uses nothing shows no list', () => {
    renderDetail(4);
    expect(listUnder(stepItem(/^Preheat the oven/))).toBeNull();
  });

  test('ingredients no step uses are listed after the last step as Also needed', () => {
    renderDetail(4);
    expect(screen.getByText('Also needed:').parentElement!.textContent).toBe(
      'Also needed: ¼ tsp nutmeg',
    );
  });

  test('no Also needed line when every ingredient is used', () => {
    state.ingredients = ALL.slice(0, 4);
    renderDetail(4);
    expect(screen.queryByText('Also needed:')).toBeNull();
  });

  test('a recipe with no steps shows no step lists and no Also needed line', () => {
    state.instructions = [];
    renderDetail(4);
    expect(screen.queryByRole('list', { name: 'Ingredients for this step' })).toBeNull();
    expect(screen.queryByText('Also needed:')).toBeNull();
    // The Ingredients card is unchanged.
    expect(screen.getByRole('heading', { name: 'Ingredients' })).toBeTruthy();
  });
});

describe('while the household catalog has not arrived', () => {
  const lists = () => screen.queryAllByRole('list', { name: 'Ingredients for this step' });

  test('lists wait while it is being fetched', () => {
    state.catalog = { data: undefined, isPending: true, fetchStatus: 'fetching' };
    renderDetail(4);
    expect(lists()).toHaveLength(0);
    expect(screen.queryByText('Also needed:')).toBeNull();
  });

  test('lists show without it when the fetch is paused (offline)', () => {
    state.catalog = { data: undefined, isPending: true, fetchStatus: 'paused' };
    renderDetail(4);
    expect(lists().length).toBeGreaterThan(0);
  });

  test('lists show without it when the fetch failed', () => {
    state.catalog = { data: undefined, isPending: false, fetchStatus: 'idle' };
    renderDetail(4);
    expect(lists().length).toBeGreaterThan(0);
  });
});

describe('Cook mode', () => {
  const stepList = () =>
    screen.queryByRole('list', { name: 'Ingredients for this step' })?.textContent ?? null;
  const next = () => fireEvent.click(screen.getByRole('button', { name: /Next/ }));

  test('shows the same list under the step being cooked, scaled', () => {
    renderCook(2);
    expect(stepList()).toBeNull(); // step 1 uses nothing
    next();
    expect(screen.getByRole('list', { name: 'Ingredients for this step' }).textContent).toBe(
      '1 clove garlic2 tbsp soy sauce',
    );
    next();
    expect(stepList()).toBe('¾ lb chicken breastssalt');
  });

  test('shows Also needed on the last step only', () => {
    renderCook(4);
    expect(screen.queryByText('Also needed:')).toBeNull();
    next();
    next();
    expect(screen.queryByText('Also needed:')).toBeNull();
    next();
    expect(screen.getByText('Also needed:').parentElement!.textContent).toBe(
      'Also needed: ¼ tsp nutmeg',
    );
    expect(stepList()).toBe('chicken breasts');
  });
});
