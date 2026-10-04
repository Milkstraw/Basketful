import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CatalogSection } from './CatalogSection';
import type { CatalogItem } from './catalogApi';

const item = (over: Partial<CatalogItem>): CatalogItem => ({
  id: over.canonical_name ?? 'i1',
  canonical_name: 'yellow onion',
  aliases: [],
  category: 'Produce',
  is_staple: false,
  is_liquid: false,
  store_id: null,
  purchase_unit: null,
  purchase_size: null,
  ...over,
});

const state = vi.hoisted(() => ({
  update: vi.fn(),
  items: [] as CatalogItem[],
  loading: false,
  /** Every `enabled` the section asked the query for, in order. */
  enabledBy: [] as boolean[],
}));

vi.mock('./catalogApi', () => ({
  // Mirrors the real hook: disabled means no data and a pending query.
  useCatalog: (_householdId: string | undefined, enabled = true) => {
    state.enabledBy.push(enabled);
    if (!enabled) return { data: undefined, isPending: true };
    return { data: state.items, isPending: state.loading };
  },
  useAddCatalogItem: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateCatalogItem: () => ({ mutate: state.update, isPending: false }),
  useDeleteCatalogItem: () => ({ mutate: vi.fn() }),
  useRestoreCatalogItem: () => ({ mutate: vi.fn() }),
}));
vi.mock('./storesApi', () => ({ useStores: () => ({ data: [] }) }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

beforeEach(() => {
  state.loading = false;
  state.enabledBy = [];
  state.items = [
    item({ canonical_name: 'yellow onion' }),
    item({ canonical_name: 'olive oil', is_staple: true, category: 'Pantry' }),
  ];
});
afterEach(() => vi.clearAllMocks());

const toggle = () => screen.getByRole('button', { expanded: false });

// The catalog holds a row per ingredient the household buys, so open by
// default it pushed export, install and sign out off the bottom of Settings.
test('the catalog is closed to begin with, and is not fetched', () => {
  render(<CatalogSection />);
  expect(screen.getByText('Aliases, aisle, store, and purchase unit')).toBeTruthy();
  expect(screen.queryByText('yellow onion')).toBeNull();
  expect(screen.queryByLabelText('New ingredient name')).toBeNull();
  expect(state.enabledBy.every((enabled) => !enabled)).toBe(true);
});

test('opening it fetches the catalog and shows what it holds', () => {
  render(<CatalogSection />);
  fireEvent.click(toggle());
  expect(state.enabledBy.at(-1)).toBe(true);
  expect(screen.getByText('2 ingredients · 1 staple')).toBeTruthy();
  expect(screen.getByText('yellow onion')).toBeTruthy();
  expect(screen.getByLabelText('New ingredient name')).toBeTruthy();
});

test('the button closes it again', () => {
  render(<CatalogSection />);
  fireEvent.click(toggle());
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

test('counts read as one, and a catalog still arriving says so', () => {
  state.items = [item({ canonical_name: 'olive oil', is_staple: true })];
  const { unmount } = render(<CatalogSection />);
  fireEvent.click(toggle());
  expect(screen.getByText('1 ingredient · 1 staple')).toBeTruthy();
  unmount();

  state.loading = true;
  state.items = [];
  render(<CatalogSection />);
  fireEvent.click(toggle());
  expect(screen.getByText('Loading…')).toBeTruthy();
});

// #97: the item sheet is mostly aisle, store, staple and unit, so its first
// field does not take focus (and raise the keyboard) when it opens.
test('a catalog item opens focused on its sheet, not a field', () => {
  render(<CatalogSection />);
  fireEvent.click(toggle());
  fireEvent.click(screen.getByRole('button', { name: 'Edit yellow onion' }));
  const sheet = screen.getByRole('dialog');
  expect(document.activeElement).toBe(sheet);
  expect(document.activeElement?.tagName).not.toBe('INPUT');
});

// #76: Liquid sits beside Staple. Ticking it is what makes a bare oz of the
// ingredient mean fluid ounces on the next list.
describe('the Liquid flag', () => {
  const open = (name: string) => {
    render(<CatalogSection />);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: `Edit ${name}` }));
  };

  test('a liquid entry carries a badge, a solid one does not', () => {
    state.items = [
      item({ canonical_name: 'milk', is_liquid: true }),
      item({ canonical_name: 'flour' }),
    ];
    render(<CatalogSection />);
    fireEvent.click(toggle());
    expect(screen.getAllByText('liquid')).toHaveLength(1);
  });

  test('the sheet shows the flag as it is, beside Staple, as a 48 px target', () => {
    state.items = [item({ canonical_name: 'milk', is_liquid: true })];
    open('milk');
    const liquid = screen.getByRole('checkbox', { name: /^Liquid/ });
    const staple = screen.getByRole('checkbox', { name: /^Staple/ });
    expect(liquid.getAttribute('aria-checked')).toBe('true');
    expect(staple.getAttribute('aria-checked')).toBe('false');
    for (const box of [liquid, staple]) {
      expect(box.closest('label')?.className).toContain('min-h-12');
    }
  });

  test('ticking it and saving sends is_liquid, and leaves the other settings as they were', () => {
    state.items = [item({ canonical_name: 'coconut milk', category: 'Canned', is_staple: true })];
    open('coconut milk');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Liquid/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(state.update).toHaveBeenCalledOnce();
    expect(state.update.mock.calls[0]![0]).toMatchObject({
      id: 'coconut milk',
      edits: { is_liquid: true, is_staple: true, category: 'Canned' },
    });
  });

  test('unticking it saves false', () => {
    state.items = [item({ canonical_name: 'milk', is_liquid: true })];
    open('milk');
    fireEvent.click(screen.getByRole('checkbox', { name: /^Liquid/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(state.update.mock.calls[0]![0].edits.is_liquid).toBe(false);
  });
});
