import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  UNSAFE_NavigationContext,
  useLocation,
  type Navigator,
} from 'react-router';
import { useContext, useEffect } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CatalogPlacement, ShopItem } from './shop';
import { PageTransitions } from '@/app/PageTransition';
import { ShopRedirect, ShoppingPage } from './ShoppingPage';

const mutations = vi.hoisted(() => ({
  toggleChecked: vi.fn(),
  toggleSkipped: vi.fn(),
  quickAdd: vi.fn(),
  setPlacement: vi.fn(),
  updateQuantity: vi.fn(),
  deleteItem: vi.fn(),
  restoreItem: vi.fn(),
  finish: vi.fn(),
}));
/** Re-renders every mounted `useStores`, as a query resolving would. */
const storeListeners = vi.hoisted(() => new Set<() => void>());
const state = vi.hoisted(() => ({
  plan: null as unknown,
  items: [] as ShopItem[],
  stores: [] as unknown[],
  catalog: [] as CatalogPlacement[],
  thisWeek: { status: null as string | null, hasList: false },
  nextWeek: { status: null as string | null, hasList: false },
}));

vi.mock('./api', () => ({
  usePlan: () => ({ data: state.plan, isPending: false, isError: false }),
  useFinishPlan: () => ({ mutate: mutations.finish, isPending: false }),
  usePlanStatus: () => ({ data: null, isPending: false, isError: false }),
  usePlanListState: (_householdId: string | undefined, weekStart: string) => ({
    data: weekStart === '2026-09-13' ? state.thisWeek : state.nextWeek,
    isPending: false,
    isError: false,
  }),
}));
vi.mock('./shopApi', async () => {
  const { useEffect, useReducer } = await vi.importActual<typeof import('react')>('react');
  const { catalogLookup } = await vi.importActual<typeof import('./shop')>('./shop');
  return {
    useCatalogLookup: () => ({ data: catalogLookup(state.catalog), isPending: false }),
    useStores: () => {
      const [, bump] = useReducer((n: number) => n + 1, 0);
      useEffect(() => {
        storeListeners.add(bump);
        return () => void storeListeners.delete(bump);
      }, []);
      return { data: state.stores, isPending: false };
    },
    usePlanItems: () => ({ data: state.items, isPending: false, isError: false, refetch: vi.fn() }),
    usePlanItemsRealtime: () => {},
    useToggleChecked: () => ({ mutate: mutations.toggleChecked, isPending: false }),
    useToggleSkipped: () => ({ mutate: mutations.toggleSkipped, isPending: false }),
    useQuickAddItem: () => ({ mutate: mutations.quickAdd, isPending: false }),
    useSetItemPlacement: () => ({
      mutate: mutations.setPlacement,
      mutateAsync: mutations.setPlacement,
      isPending: false,
    }),
    useUpdateItemQuantity: () => ({ mutateAsync: mutations.updateQuantity, isPending: false }),
    useDeleteItem: () => ({ mutate: mutations.deleteItem, isPending: false }),
    useRestoreItem: () => ({ mutate: mutations.restoreItem, isPending: false }),
  };
});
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
  is_liquid: false,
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
  state.catalog = [
    { canonical_name: 'milk', aliases: [], category: 'Dairy & Eggs' },
    { canonical_name: 'egg', aliases: [], category: 'Dairy & Eggs' },
  ];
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
    {
      householdId: 'h1',
      week: '2026-09-13',
      storeId: 'winco',
      name: 'Paper towels',
      category: 'Other',
      mergeItemId: null,
    },
    expect.anything(),
  );
});

// #79: a week nobody has touched has no plan row, so there is no plan id to
// hand the quick-add. It gets the household and the week instead, and the RPC
// makes the plan.
test('quick-add works on a week with no plan yet', () => {
  state.plan = null;
  state.items = [];
  renderAt('/plan/2026-10-04/shop?store=winco');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('0 things to buy');
  fireEvent.change(screen.getByLabelText('Add something to Winco'), { target: { value: 'milk' } });
  fireEvent.submit(screen.getByLabelText('Add something to Winco').closest('form')!);
  expect(mutations.quickAdd).toHaveBeenCalledWith(
    {
      householdId: 'h1',
      week: '2026-10-04',
      storeId: 'winco',
      name: 'Milk',
      category: 'Dairy & Eggs',
      mergeItemId: null,
    },
    expect.anything(),
  );
});

// #73: the catalog files a quick-added item, the name is sentence-cased with
// its plural kept, and a name already on this store's list merges.
const quickAdd = (store: string, text: string) => {
  const field = screen.getByLabelText(`Add something to ${store}`);
  fireEvent.change(field, { target: { value: text } });
  fireEvent.submit(field.closest('form')!);
};

test('quick-add files a name the catalog knows in its aisle, plural and all', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  quickAdd('Winco', 'eggs');
  expect(mutations.quickAdd).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Eggs', category: 'Dairy & Eggs', mergeItemId: null }),
    expect.anything(),
  );
});

test('quick-add of a name already on the store tab merges into that row', () => {
  renderAt('/plan/2026-09-13/shop?store=winco');
  quickAdd('Winco', 'milk');
  expect(mutations.quickAdd).toHaveBeenCalledWith(
    expect.objectContaining({ mergeItemId: 'milk' }),
    expect.anything(),
  );
});

test('the same name on another store tab is a new row there', () => {
  renderAt('/plan/2026-09-13/shop?store=costco');
  quickAdd('Costco', 'milk');
  expect(mutations.quickAdd).toHaveBeenCalledWith(
    expect.objectContaining({ storeId: 'costco', category: 'Dairy & Eggs', mergeItemId: null }),
    expect.anything(),
  );
});

test('an unknown manual item has a Pick aisle chip; one aisle tap files it and teaches the catalog', () => {
  state.items.push(
    item({ id: 'tom', name: 'Tomatoes', is_manual: true }),
    item({ id: 'string', name: 'String', is_manual: true, category: 'Household' }),
  );
  state.catalog.push({ canonical_name: 'twine', aliases: [], category: 'Other' });
  state.items.push(item({ id: 'twine', name: 'Twine', is_manual: true }));
  renderAt('/plan/2026-09-13/shop?store=winco');
  // Only Tomatoes: String has an aisle, and the catalog knows Twine (Other on purpose).
  const chips = screen.getAllByRole('button', { name: 'Pick aisle' });
  expect(chips).toHaveLength(1);
  expect(chips[0]!.className).toContain('min-h-12');
  fireEvent.click(chips[0]!);
  // The chip does not tick the row.
  expect(mutations.toggleChecked).not.toHaveBeenCalled();
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('Which aisle is Tomatoes in?')).toBeTruthy();
  const produce = within(dialog).getByRole('button', { name: 'Produce' });
  expect(produce.className).toContain('min-h-12');
  fireEvent.click(produce);
  expect(mutations.setPlacement).toHaveBeenCalledWith(
    { id: 'tom', category: 'Produce', storeId: 'winco', catalogName: 'tomato' },
    expect.anything(),
  );
});

test('a recipe item in Other has no Pick aisle chip', () => {
  state.items.push(item({ id: 'mystery', name: 'Mystery spice', is_manual: false }));
  renderAt('/plan/2026-09-13/shop?store=winco');
  expect(screen.queryByRole('button', { name: 'Pick aisle' })).toBeNull();
});

test('the long-press sheet teaches the catalog a typed item under its key', () => {
  state.items.push(item({ id: 'tom', name: 'Tomatoes', is_manual: true }));
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(screen.getByRole('button', { name: 'Tomatoes options' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Produce' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(mutations.setPlacement).toHaveBeenCalledWith({
    id: 'tom',
    category: 'Produce',
    storeId: 'winco',
    catalogName: 'tomato',
  });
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

// The list writes the selected store into its own query string. Tapping another
// tab holds the list on stage while it leaves, and its stores can arrive in
// that window. A replace from the leaving list resolved against its own path
// and overwrote the tab just tapped, landing the reader back on the list.
test('stores arriving while the list is leaving do not pull the reader back to it', () => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false }),
  });
  Object.defineProperty(window.Element.prototype, 'animate', {
    configurable: true,
    value: () => ({}),
  });
  vi.useFakeTimers();
  const stores = state.stores;
  state.stores = [];
  try {
    render(
      <MemoryRouter initialEntries={['/plan/2026-09-13/shop']}>
        <Link to="/settings">Settings</Link>
        <PageTransitions>
          <Route path="/plan/:weekStart/shop" element={<ShoppingPage />} />
          <Route path="/settings" element={<h1>Settings</h1>} />
        </PageTransitions>
        <Where />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('where').textContent).toBe('/plan/2026-09-13/shop');

    // The stores land in the same tick the tap starts the list's exit.
    state.stores = stores;
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    expect(screen.getByTestId('where').textContent).toBe('/settings');

    act(() => void vi.advanceTimersByTime(2000));
    expect(screen.getByTestId('where').textContent).toBe('/settings');
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
  } finally {
    delete (window as { matchMedia?: unknown }).matchMedia;
    delete (window.Element.prototype as { animate?: unknown }).animate;
    vi.useRealTimers();
  }
});

// The router pushes a tap's history entry at once and renders it in a
// transition. Stores arriving in that gap re-render the list while even the
// transition context still names it, so only the history itself can tell.
test('stores arriving between a tap and its render do not overwrite the tap', () => {
  const stores = state.stores;
  state.stores = [];
  const grabbed: { history?: Navigator } = {};
  function Grab() {
    const { navigator } = useContext(UNSAFE_NavigationContext);
    useEffect(() => {
      grabbed.history = navigator;
    }, [navigator]);
    return null;
  }
  render(
    <MemoryRouter initialEntries={['/plan/2026-09-13/shop']}>
      <Grab />
      <PageTransitions>
        <Route path="/plan/:weekStart/shop" element={<ShoppingPage />} />
        <Route path="/settings" element={<h1>Settings</h1>} />
      </PageTransitions>
      <Where />
    </MemoryRouter>,
  );
  act(() => {
    grabbed.history!.push('/settings');
    state.stores = stores;
    storeListeners.forEach((bump) => bump());
  });
  expect(screen.getByTestId('where').textContent).toBe('/settings');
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

// #133: shopping is finished from the list, not the plan.
test('Finish shopping sits on the list and offers the roll-over', () => {
  renderAt('/plan/2026-09-13/shop');
  fireEvent.click(screen.getByRole('button', { name: 'Finish shopping' }));
  fireEvent.click(screen.getByRole('button', { name: 'Move to next week' }));
  expect(mutations.finish).toHaveBeenCalledWith(
    { planId: 'p1', rollOver: true },
    expect.anything(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Just finish' }));
  expect(mutations.finish).toHaveBeenCalledWith(
    { planId: 'p1', rollOver: false },
    expect.anything(),
  );
  cleanup();

  state.plan = { ...(state.plan as object), status: 'done' };
  renderAt('/plan/2026-09-13/shop');
  expect(screen.queryByRole('button', { name: 'Finish shopping' })).toBeNull();
  expect(screen.getByText('Shopping is done.')).toBeTruthy();
});
