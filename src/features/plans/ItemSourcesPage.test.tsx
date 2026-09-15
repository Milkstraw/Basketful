import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ItemSourcesPage } from './ItemSourcesPage';

const state = vi.hoisted(() => ({
  plan: null as unknown,
  item: null as unknown,
  planError: false,
  itemError: false,
  refetchPlan: () => {},
  refetchItem: () => {},
}));

vi.mock('./api', () => ({
  usePlan: () => ({
    data: state.plan,
    isPending: false,
    isError: state.planError,
    refetch: state.refetchPlan,
  }),
}));
vi.mock('./shopApi', () => ({
  usePlanItem: () => ({
    data: state.item,
    isPending: false,
    isError: state.itemError,
    refetch: state.refetchItem,
  }),
}));
vi.mock('@/features/recipes/detailApi', () => ({
  usePlanDefaults: () => ({ data: { defaultServings: 4, weekStartDow: 0, unitSystem: 'us' } }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' }, isPending: false }),
}));

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/plan/:weekStart/shop/item/:itemId" element={<ItemSourcesPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  state.planError = false;
  state.itemError = false;
  state.plan = { id: 'p1', week_start: '2026-09-13', status: 'shopping', generated_at: null };
  state.item = {
    id: 'onion',
    store_id: 'winco',
    store: { name: 'Winco' },
    name: 'Yellow onion',
    quantity: 2,
    unit: null,
    quantity_display: '2',
    purchase_display: null,
    category: 'Produce',
    is_checked: false,
    is_skipped: false,
    is_manual: false,
    is_staple: false,
    is_optional: false,
    position: 0,
    sources: [
      {
        recipe_id: 'r1',
        version_id: 'v1',
        title: 'Tacos',
        raw_text: '1 large onion, diced',
        quantity: 1,
        unit: null,
      },
      {
        recipe_id: 'r2',
        version_id: 'v2',
        title: 'Chili',
        raw_text: '1 medium onion, chopped',
        quantity: 1,
        unit: null,
      },
      {
        recipe_id: 'r1',
        version_id: 'v1',
        title: 'Tacos',
        raw_text: 'another onion',
        quantity: 1,
        unit: null,
      },
    ],
  };
});
afterEach(() => cleanup());

test('header shows the item and total; recipes are grouped with links to the version used', () => {
  renderAt('/plan/2026-09-13/shop/item/onion');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Yellow onion — 2');
  expect(screen.getByText('Produce · Winco')).toBeTruthy();

  const tacos = screen.getByRole('link', { name: 'Open Tacos' });
  expect(tacos).toHaveProperty('pathname', '/recipes/r1');
  expect(tacos).toHaveProperty('search', '?version=v1');
  expect(screen.getByText('“1 large onion, diced”')).toBeTruthy();
  expect(screen.getByText('“another onion”')).toBeTruthy();

  const chili = screen.getByRole('link', { name: 'Open Chili' });
  expect(chili).toHaveProperty('search', '?version=v2');
});

test('a manual item has no sources', () => {
  state.item = { ...(state.item as object), sources: [], is_manual: true };
  renderAt('/plan/2026-09-13/shop/item/onion');
  expect(screen.getByText('Added by hand, not from a recipe.')).toBeTruthy();
});

test('a removed item shows "No longer on the list"', () => {
  state.item = null;
  renderAt('/plan/2026-09-13/shop/item/onion');
  expect(screen.getByText('No longer on the list.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Back to the list' })).toHaveProperty(
    'pathname',
    '/plan/2026-09-13/shop',
  );
});

test('a fetch error shows a retry banner, not the "No longer on the list" dead end (P3-08)', () => {
  state.item = null;
  state.itemError = true;
  const refetch = vi.fn();
  state.refetchItem = refetch;
  renderAt('/plan/2026-09-13/shop/item/onion');

  expect(screen.getByText('This item could not be loaded.')).toBeTruthy();
  expect(screen.queryByText('No longer on the list.')).toBeNull();
  screen.getByRole('button', { name: 'Retry' }).click();
  expect(refetch).toHaveBeenCalled();
});
