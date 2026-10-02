import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ShopItem } from './shop';
import { ShopRedirect, ShoppingPage } from './ShoppingPage';

const mutations = vi.hoisted(() => ({
  toggleChecked: vi.fn(),
  toggleSkipped: vi.fn(),
  quickAdd: vi.fn(),
  setPlacement: vi.fn(),
  updateQuantity: vi.fn(),
  deleteItem: vi.fn(),
  restoreItem: vi.fn(),
}));
const state = vi.hoisted(() => ({
  plan: null as unknown,
  items: [] as ShopItem[],
  stores: [] as unknown[],
  thisWeek: { status: null as string | null, hasList: false },
  nextWeek: { status: null as string | null, hasList: false },
}));

vi.mock('./api', () => ({
  usePlan: () => ({ data: state.plan, isPending: false, isError: false }),
  usePlanStatus: () => ({ data: null, isPending: false, isError: false }),
  usePlanListState: (_householdId: string | undefined, weekStart: string) => ({
    data: weekStart === '2026-09-13' ? state.thisWeek : state.nextWeek,
    isPending: false,
    isError: false,
  }),
}));
vi.mock('./shopApi', () => ({
  usePlanItems: () => ({ data: state.items, isPending: false, isError: false, refetch: vi.fn() }),
  usePlanItemsRealtime: () => {},
  useStores: () => ({ data: state.stores, isPending: false }),
  useToggleChecked: () => ({ mutate: mutations.toggleChecked, isPending: false }),
  useToggleSkipped: () => ({ mutate: mutations.toggleSkipped, isPending: false }),
  useQuickAddItem: () => ({ mutate: mutations.quickAdd, isPending: false }),
  useSetItemPlacement: () => ({ mutateAsync: mutations.setPlacement, isPending: false }),
  useUpdateItemQuantity: () => ({ mutateAsync: mutations.updateQuantity, isPending: false }),
  useDeleteItem: () => ({ mutate: mutations.deleteItem, isPending: false }),
  useRestoreItem: () => ({ mutate: mutations.restoreItem, isPending: false }),
}));
vi.mock('@/features/recipes/detailApi', () => ({
  usePlanDefaults: () => ({ data: { defaultServings: 4, weekStartDow: 0 }, isPending: false }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' }, isPending: false }),
}));

let n = 0;
const item = (over: Partial<ShopItem>): ShopItem => ({
  id: `i${++n}`,
  store_id: 'winco',
  name: `item ${n}`,
  quantity: null,
  unit: null,
  quantity_display: null,
  purchase_display: null,
  category: 'Other',
  is_checked: false,
  is_skipped: false,
  is_manual: false,
  is_staple: false,
  is_optional: false,
  sources: [],
  position: n,
  ...over,
});

function Where() {
  return <p data-testid="where">{useLocation().pathname + useLocation().search}</p>;
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/shop" element={<ShopRedirect />} />
        <Route path="/plan/:weekStart/shop" element={<ShoppingPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  state.thisWeek = { status: null, hasList: false };
  state.nextWeek = { status: null, hasList: false };
  Object.values(mutations).forEach((m) => m.mockReset());
  mutations.setPlacement.mockResolvedValue(undefined);
  mutations.updateQuantity.mockResolvedValue(undefined);
  state.plan = {
    id: 'p1',
    week_start: '2026-09-13',
    status: 'shopping',
    generated_at: '2026-09-01T00:00:00Z',
  };
  state.stores = [
    {
      id: 'winco',
      name: 'Winco',
      position: 0,
      is_default: true,
      aisle_order: ['Produce', 'Dairy & Eggs'],
    },
    {
      id: 'costco',
      name: 'Costco',
      position: 1,
      is_default: false,
      aisle_order: ['Produce', 'Dairy & Eggs'],
    },
  ];
  state.items = [
    item({
      id: 'onion',
      name: 'Yellow onion',
      category: 'Produce',
      quantity_display: '2',
      sources: [
        {
          recipe_id: 'r1',
          version_id: 'v1',
          title: 'Tacos',
          raw_text: '1 onion',
          quantity: 1,
          unit: null,
        },
      ],
    }),
    item({
      id: 'milk',
      name: 'Milk',
      category: 'Dairy & Eggs',
      quantity_display: '3 cups',
      purchase_display: '¾ quart',
    }),
    item({ id: 'staple', name: 'Salt', category: 'Dairy & Eggs', is_staple: true }),
    item({ id: 'other-store', name: 'Kirkland nuts', store_id: 'costco', category: 'Produce' }),
  ];
});
afterEach(() => {
  cleanup();
});

test('store tabs show remaining of total; switching tabs updates the URL', () => {
  renderAt('/plan/2026-09-13/shop');
  expect(screen.getByRole('button', { name: /Winco/ }).textContent).toContain('3 of 3');
  expect(screen.getByRole('button', { name: /Costco/ }).textContent).toContain('1 of 1');
  fireEvent.click(screen.getByRole('button', { name: /Costco/ }));
  expect(screen.getAllByTestId('where').at(-1)!.textContent).toBe(
    '/plan/2026-09-13/shop?store=costco',
  );
  expect(screen.getByText('Kirkland nuts')).toBeTruthy();
});

test('items are grouped by aisle in the store order, with a link icon only when sourced from a recipe', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  const groups = screen
    .getAllByText(/Produce|Dairy & Eggs/, { selector: 'p' })
    .map((el) => el.textContent);
  expect(groups).toEqual(['Produce', 'Dairy & Eggs']);
  expect(screen.getByRole('link', { name: 'Recipes using Yellow onion' })).toHaveProperty(
    'pathname',
    '/plan/2026-09-13/shop/item/onion',
  );
  expect(screen.queryByRole('link', { name: 'Recipes using Milk' })).toBeNull();
});

test('tapping a row toggles checked', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(screen.getByText('Yellow onion'));
  expect(mutations.toggleChecked).toHaveBeenCalledWith({ id: 'onion', value: true });
});

test('quick-add pins the new item to the current store', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.change(screen.getByLabelText('Add something to Winco'), {
    target: { value: 'Paper towels' },
  });
  fireEvent.submit(screen.getByLabelText('Add something to Winco').closest('form')!);
  expect(mutations.quickAdd).toHaveBeenCalledWith(
    { storeId: 'winco', name: 'Paper towels' },
    expect.anything(),
  );
});

test('the staples summary lists staples for the current store, collapsed by default', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  expect(screen.getByText('Staples · 1')).toBeTruthy();
  // Salt still shows once, in its aisle; the summary adds a second row once expanded.
  expect(screen.getAllByText('Salt')).toHaveLength(1);
  fireEvent.click(screen.getByText('Staples · 1'));
  expect(screen.getAllByText('Salt')).toHaveLength(2);
});

test('the long-press sheet saves a category and store change through the RPC mutation', async () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(screen.getByRole('button', { name: 'Yellow onion options' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Pantry' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Costco' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(mutations.setPlacement).toHaveBeenCalledWith({
    id: 'onion',
    category: 'Pantry',
    storeId: 'costco',
  });
});

test('skip from the sheet toggles is_skipped', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(screen.getByRole('button', { name: 'Yellow onion options' }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip · already have it' }));
  expect(mutations.toggleSkipped).toHaveBeenCalledWith(
    { id: 'onion', value: true },
    expect.anything(),
  );
});

test('an empty list offers a way back to the plan', () => {
  state.items = [];
  renderAt('/plan/2026-09-13/shop?store=winco');
  expect(screen.getByText('Nothing to buy yet. Generate a list from the plan.')).toBeTruthy();
  // Once, not once for the week and again for the open store tab.
  expect(screen.queryByText(/Nothing on the list for/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Go to the plan' }));
  expect(screen.getAllByTestId('where').at(-1)!.textContent).toBe('/plan/2026-09-13');
});

// Today is in the week of Sep 13 (the suite's pinned clock). The tab used to
// jump to next week when the list was built there; it no longer does, and the
// week chevrons are the way across. docs/specs/FIX-open-on-current-week.md.
test('the Shop tab stays on this week even when next week has the list', () => {
  state.nextWeek = { status: 'shopping', hasList: true };
  renderAt('/shop');
  expect(screen.getAllByTestId('where')[0]!.textContent).toMatch(/^\/plan\/2026-09-13\/shop/);
});

test('the Shop tab stays on this week when this week has the list', () => {
  state.thisWeek = { status: 'shopping', hasList: true };
  state.nextWeek = { status: 'shopping', hasList: true };
  renderAt('/shop');
  expect(screen.getAllByTestId('where')[0]!.textContent).toMatch(/^\/plan\/2026-09-13\/shop/);
});

test('the week chevrons walk the list a week at a time', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
  expect(screen.getAllByTestId('where')[0]!.textContent).toMatch(/^\/plan\/2026-09-20\/shop/);
  cleanup();

  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(screen.getByRole('button', { name: 'Previous week' }));
  expect(screen.getAllByTestId('where')[0]!.textContent).toMatch(/^\/plan\/2026-09-06\/shop/);
});

// #97: the item sheet is mostly for the aisle, store, skip and delete, so it
// opens with no field focused and no keyboard over it. Quantity takes focus
// when tapped and saves as before.
test('the item sheet opens focused on itself, not Quantity, and Quantity still saves', async () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(screen.getByRole('button', { name: 'Yellow onion options' }));
  const sheet = screen.getByRole('dialog');
  const quantity = within(sheet).getByRole('textbox', { name: 'Quantity' });
  expect(document.activeElement).toBe(sheet);
  expect(document.activeElement).not.toBe(quantity);

  quantity.focus();
  expect(document.activeElement).toBe(quantity);
  fireEvent.change(quantity, { target: { value: '3' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
  expect(mutations.updateQuantity).toHaveBeenCalledWith({ id: 'onion', quantityDisplay: '3' });
});
