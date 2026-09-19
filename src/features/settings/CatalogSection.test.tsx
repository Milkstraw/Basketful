import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CatalogSection } from './CatalogSection';
import type { CatalogItem } from './catalogApi';

const item = (over: Partial<CatalogItem>): CatalogItem =>
  ({
    id: over.canonical_name ?? 'i1',
    household_id: 'h1',
    canonical_name: 'yellow onion',
    aliases: [],
    category: 'Produce',
    is_staple: false,
    store_id: null,
    purchase_unit: null,
    purchase_size: null,
    ...over,
  }) as CatalogItem;

const state = vi.hoisted(() => ({ items: [] as unknown[], loading: false }));

vi.mock('./catalogApi', () => ({
  useCatalog: () => ({ data: state.items, isLoading: state.loading }),
  useAddCatalogItem: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateCatalogItem: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteCatalogItem: () => ({ mutate: vi.fn() }),
  useRestoreCatalogItem: () => ({ mutate: vi.fn() }),
}));
vi.mock('./storesApi', () => ({ useStores: () => ({ data: [] }) }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

beforeEach(() => {
  state.loading = false;
  state.items = [
    item({ canonical_name: 'yellow onion' }),
    item({ canonical_name: 'olive oil', is_staple: true, category: 'Pantry' }),
  ];
});
afterEach(() => vi.clearAllMocks());

const toggle = () => screen.getByRole('button', { expanded: false });

// The catalog holds a row per ingredient the household buys, so open by
// default it pushed export, install and sign out off the bottom of Settings.
test('the catalog is closed to begin with, and says how much it holds', () => {
  render(<CatalogSection />);
  expect(screen.getByText('2 ingredients · 1 staple')).toBeTruthy();
  expect(screen.queryByText('yellow onion')).toBeNull();
  expect(screen.queryByLabelText('New ingredient name')).toBeNull();
});

test('the button opens the list and closes it again', () => {
  render(<CatalogSection />);
  fireEvent.click(toggle());
  expect(screen.getByText('yellow onion')).toBeTruthy();
  expect(screen.getByLabelText('New ingredient name')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { expanded: true }));
  expect(screen.queryByText('yellow onion')).toBeNull();
});

test('the staples filter still works once open', () => {
  render(<CatalogSection />);
  fireEvent.click(toggle());
  fireEvent.click(screen.getByRole('radio', { name: 'Staples' }));
  expect(screen.getByText('olive oil')).toBeTruthy();
  expect(screen.queryByText('yellow onion')).toBeNull();
});

test('counts read as one, and a loading catalog says so', () => {
  state.items = [item({ canonical_name: 'olive oil', is_staple: true })];
  const { unmount } = render(<CatalogSection />);
  expect(screen.getByText('1 ingredient · 1 staple')).toBeTruthy();
  unmount();

  state.loading = true;
  state.items = [];
  render(<CatalogSection />);
  expect(screen.getByText('Loading…')).toBeTruthy();
});
