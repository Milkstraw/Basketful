import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import { AddRecipePage } from './AddRecipePage';
import type { LibraryRecipe } from './library';

const state = vi.hoisted(() => ({
  pending: false,
  recipes: [] as LibraryRecipe[],
  add: vi.fn(),
  remove: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { success: state.toastSuccess, error: state.toastError } }));
vi.mock('./detailApi', () => ({
  useAddToWeek: () => ({ mutate: state.add, isPending: state.pending }),
}));
vi.mock('@/features/plans/api', () => ({
  useRemovePlanRecipe: () => ({ mutate: state.remove }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));
vi.mock('./libraryApi', () => ({
  useLibrary: () => ({ data: state.recipes, isPending: false, isError: false, isSuccess: true }),
  useSearchIds: (q: string) => ({
    data: q.trim() ? new Set(['chili']) : undefined,
    isFetching: false,
  }),
  useSignedImageUrls: () => ({ data: new Map() }),
}));
vi.mock('./api', () => ({
  useTagVocabulary: () => ({
    data: [{ id: '1', family: 'cuisine', slug: 'mexican', label: 'Mexican', synonyms: [] }],
  }),
}));

function recipe(over: Partial<LibraryRecipe>): LibraryRecipe {
  return {
    id: 'x',
    title: 'X',
    tint: 0,
    imagePath: null,
    versionId: 'v',
    versionServings: 2,
    edited: false,
    tags: [],
    ingredientNames: [],
    totalMinutes: null,
    favorite: false,
    archived: false,
    global: false,
    cookedCount: 0,
    lastCookedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...over,
  };
}

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/plan/:weekStart/add/:day" element={<AddRecipePage />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}
const where = () => screen.getByTestId('where').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  state.pending = false;
  state.recipes = [
    recipe({
      id: 'tacos',
      title: 'Tacos',
      versionId: 'tacos-v',
      versionServings: 8,
      tags: [{ family: 'cuisine', slug: 'mexican', label: 'Mexican' }],
    }),
    recipe({ id: 'chili', title: 'Chili', versionId: 'chili-v' }),
  ];
});

test('tapping a card adds it to that day, closes to the plan, and never opens the recipe', () => {
  renderAt('/plan/2026-09-20/add/1');
  expect(screen.getByText('Add to MON 21')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Tacos/ }));
  expect(state.add).toHaveBeenCalledTimes(1);
  expect(state.add.mock.calls[0]![0]).toEqual({
    recipeId: 'tacos',
    versionId: 'tacos-v',
    weekStart: '2026-09-20',
    // #77: at the recipe's own yield (it makes 8), not a household default.
    multiplier: 1,
    day: 1,
  });
  act(() => state.add.mock.calls[0]![1].onSuccess({ id: 'pr1', planId: 'p1' }));
  expect(where()).toBe('/plan/2026-09-20');
});

test('the toast says where, and its Undo removes the row the add returned, once', () => {
  renderAt('/plan/2026-09-20/add/1');
  fireEvent.click(screen.getByRole('button', { name: /Tacos/ }));
  act(() => state.add.mock.calls[0]![1].onSuccess({ id: 'pr1', planId: 'p1' }));
  const [label, options] = state.toastSuccess.mock.calls[0]!;
  expect(label).toBe('Added to MON 21');
  options.action.onClick();
  options.action.onClick();
  expect(state.remove).toHaveBeenCalledTimes(1);
  expect(state.remove).toHaveBeenCalledWith({ id: 'pr1', planId: 'p1' });
});

test('an Unscheduled add stays open with its own toast', () => {
  renderAt('/plan/2026-09-20/add/u');
  expect(screen.getByText('Add to Unscheduled')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Tacos/ }));
  expect(state.add.mock.calls[0]![0].day).toBeNull();
  act(() => state.add.mock.calls[0]![1].onSuccess({ id: 'pr1', planId: 'p1' }));
  expect(state.toastSuccess.mock.calls[0]![0]).toBe('Added to Unscheduled');
  expect(where()).toBe('/plan/2026-09-20/add/u');
});

test('a refused add shows an error and stays open', () => {
  renderAt('/plan/2026-09-20/add/1');
  fireEvent.click(screen.getByRole('button', { name: /Tacos/ }));
  act(() => state.add.mock.calls[0]![1].onError(new Error('day taken')));
  expect(state.toastError).toHaveBeenCalled();
  expect(where()).toBe('/plan/2026-09-20/add/1');
});

test("the card's icon opens the recipe carrying the day", () => {
  renderAt('/plan/2026-09-20/add/1');
  expect(screen.getByRole('link', { name: 'Open Tacos' }).getAttribute('href')).toBe(
    '/recipes/tacos?week=2026-09-20&day=1',
  );
});

test('search and a filter narrow the grid and live in the URL', () => {
  renderAt('/plan/2026-09-20/add/1?cuisine=mexican');
  expect(screen.queryByRole('button', { name: /Chili/ })).toBeNull();
  expect(screen.getByRole('button', { name: /Tacos/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Mexican' }));
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  fireEvent.change(screen.getByLabelText('Search recipes'), { target: { value: 'chili' } });
  expect(where()).toBe('/plan/2026-09-20/add/1?q=chili');
  expect(screen.queryByRole('button', { name: /Tacos/ })).toBeNull();
  expect(screen.getByRole('button', { name: /Chili/ })).toBeTruthy();
});

test('a bad week or day redirects to /plan', () => {
  renderAt('/plan/not-a-date/add/9');
  expect(where()).toBe('/plan');
});

test('a pending add ignores a second tap', () => {
  state.pending = true;
  renderAt('/plan/2026-09-20/add/1');
  fireEvent.click(screen.getByRole('button', { name: /Tacos/ }));
  fireEvent.click(screen.getByRole('button', { name: /Chili/ }));
  expect(state.add).not.toHaveBeenCalled();
});

test('a curated Basketful recipe is not added from here', () => {
  state.recipes = [recipe({ id: 'c', title: 'Curated', global: true })];
  renderAt('/plan/2026-09-20/add/1?basketful=1');
  fireEvent.click(screen.getByRole('button', { name: /Curated/ }));
  expect(state.add).not.toHaveBeenCalled();
  expect(state.toastError).toHaveBeenCalled();
});
