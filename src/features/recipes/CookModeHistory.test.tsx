// #80: Cook mode's exit returns to the recipe instead of pushing a second copy
// of it, so Back from the recipe goes where the recipe was opened from and
// never reopens Cook mode. Each test drives the real history in a memory
// router; `gesture` is the phone's own back swipe, a bare history step.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RecipeDetail } from './detailApi';
import { CookModePage } from './CookModePage';
import { RecipeDetailPage } from './RecipeDetailPage';

const state = vi.hoisted(() => ({
  recipe: null as unknown,
  broken: false,
  ingredients: [] as unknown[],
}));

vi.mock('./detailApi', () => ({
  recipeKey: (id: string) => ['recipes', id],
  useRecipe: () =>
    state.broken
      ? { data: undefined, isPending: false, isError: true }
      : { data: state.recipe, isPending: false, isError: false },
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
// #146: these households have cook mode; the free lock has its own test.
vi.mock('@/features/settings/planApi', () => ({
  useHouseholdPlan: () => ({ isLoading: false, data: null }),
}));
vi.mock('@/lib/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useSession: () => ({ user: { id: 'me' } }),
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

const version = (id: string, kind: 'original' | 'variant', title: string) => ({
  id,
  kind,
  scope: 'household' as const,
  scope_user_id: kind === 'variant' ? 'me' : null,
  title,
  servings: 2,
  prep_minutes: 5,
  cook_minutes: 10,
  instructions: [{ text: 'Grill.' }, { text: 'Serve.' }],
  notes: null,
  is_locked: false,
  created_by: 'me',
  updated_at: '2026-09-01T00:00:00Z',
});

beforeEach(() => {
  state.broken = false;
  state.ingredients = [];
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
      version('v-original', 'original', 'Tacos'),
      version('v-mine', 'variant', 'My tacos'),
    ],
    tags: [],
  } satisfies RecipeDetail;
});
afterEach(cleanup);

/** Where the history is, and the phone's back gesture: a bare history step. */
function Probe() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <>
      <output data-testid="at">{location.pathname + location.search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        Back gesture
      </button>
    </>
  );
}

function Screen({ name }: { name: string }) {
  return (
    <>
      <h1>{name}</h1>
      <Link to="/recipes/r1">Tacos</Link>
    </>
  );
}

function renderAt(entries: string[]) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <Probe />
        <Routes>
          <Route path="/start" element={<Screen name="Start" />} />
          <Route path="/recipes" element={<Screen name="Library" />} />
          <Route path="/plan/:week" element={<Screen name="Plan" />} />
          <Route path="/recipes/:id" element={<RecipeDetailPage />} />
          <Route path="/recipes/:id/cook" element={<CookModePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const at = () => screen.getByTestId('at').textContent;
const openRecipe = () => fireEvent.click(screen.getByRole('link', { name: 'Tacos' }));
const openCook = () => fireEvent.click(screen.getByRole('link', { name: 'Cook mode' }));
const exitCook = () => fireEvent.click(screen.getByRole('button', { name: 'Exit cook mode' }));
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));
const gesture = () => fireEvent.click(screen.getByRole('button', { name: 'Back gesture' }));
const servingsShown = () => screen.getByText(/^\d+$/, { selector: '[aria-live]' }).textContent;

for (const [how, step] of [
  ['the Back button', back],
  ['the back gesture', gesture],
] as const) {
  test(`library → recipe → Cook mode → exit → ${how}: the library, and never Cook mode`, () => {
    renderAt(['/start', '/recipes']);
    openRecipe();
    openCook();
    expect(at()).toMatch(/^\/recipes\/r1\/cook/);
    exitCook();
    expect(at()).toBe('/recipes/r1');

    step();
    expect(at()).toBe('/recipes');
    expect(screen.getByRole('heading', { name: 'Library' })).toBeTruthy();
    gesture();
    expect(at()).toBe('/start');
  });

  test(`plan → recipe → Cook mode → exit → ${how}: the plan`, () => {
    renderAt(['/start', '/plan/2026-09-28']);
    openRecipe();
    openCook();
    exitCook();
    step();
    expect(at()).toBe('/plan/2026-09-28');
    gesture();
    expect(at()).toBe('/start');
  });

  test(`Cook mode opened from a link → exit → ${how}: never Cook mode again`, () => {
    renderAt(['/start', '/recipes/r1/cook?version=v-original&servings=6']);
    exitCook();
    expect(at()).toBe('/recipes/r1?version=v-original');
    // The exit replaced Cook mode, so it shows the servings it was cooking.
    expect(servingsShown()).toBe('6');

    step();
    expect(at()).toBe('/start');
  });
}

// The library has no Back button of its own, so only the gesture applies.
test('the broken-recipe state → exit: the library, and Back never reaches the broken page', () => {
  state.broken = true;
  renderAt(['/start', '/recipes/r1/cook?version=v-original']);
  expect(screen.getByText('This recipe could not be loaded.')).toBeTruthy();
  exitCook();
  expect(at()).toBe('/recipes');
  expect(screen.getByRole('heading', { name: 'Library' })).toBeTruthy();

  gesture();
  expect(at()).toBe('/start');
});

test('exit returns to the same version and servings the recipe showed before Cook mode', () => {
  // Our version, opened by link, with servings stepped from its yield of 2 to 6.
  renderAt(['/start', '/recipes', '/recipes/r1?version=v-mine']);
  expect(servingsShown()).toBe('2');
  for (let i = 0; i < 4; i++)
    fireEvent.click(screen.getByRole('button', { name: 'More servings' }));
  expect(servingsShown()).toBe('6');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('My tacos');

  openCook();
  expect(at()).toBe('/recipes/r1/cook?version=v-mine&servings=6');
  exitCook();
  expect(at()).toBe('/recipes/r1?version=v-mine');
  expect(servingsShown()).toBe('6');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('My tacos');

  back();
  expect(at()).toBe('/recipes');
});

// #77: no household default. Cook mode cooks the recipe's own yield unless the
// page asked for more or fewer, and an unknown yield has no count at all.
test("Cook mode without servings cooks the recipe's yield; an unknown yield has no count", () => {
  state.ingredients = [
    {
      position: 0,
      section: null,
      raw_text: '1 lb chicken',
      quantity: 1,
      unit: 'lb',
      quantity_max: null,
      name: 'chicken',
      prep_note: null,
      is_optional: false,
    },
  ];
  renderAt(['/recipes/r1/cook?version=v-original']);
  expect(screen.getByText('Ingredients for 2')).toBeTruthy();
  expect(screen.getByText('1 lb')).toBeTruthy();
  cleanup();

  (state.recipe as RecipeDetail).versions[0]!.servings = null;
  renderAt(['/recipes/r1/cook?version=v-original']);
  expect(screen.getByText('Ingredients')).toBeTruthy();
  expect(screen.getByText('1 lb')).toBeTruthy();
});

// #77: a recipe opened from a plan card hands the card to Cook mode, so the exit
// that cannot step back still lands on the page that edits that card.
test('Cook mode from a link with a plan card exits onto the same card', () => {
  renderAt(['/start', '/recipes/r1/cook?version=v-original&servings=6&planRecipe=pr1']);
  exitCook();
  expect(at()).toBe('/recipes/r1?version=v-original&planRecipe=pr1');
});
