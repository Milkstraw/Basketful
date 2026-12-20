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
/** The same for `usePlanItems`: a refetch, or an optimistic write, landing (#144). */
const itemListeners = vi.hoisted(() => new Set<() => void>());
/** Stands in for shopApi's `pendingMutations`: ids this device is still saving. */
const pending = vi.hoisted(() => new Map<string, number>());
const toasts = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock('sonner', () => toasts);
const state = vi.hoisted(() => ({
  plan: null as unknown,
  items: [] as ShopItem[],
  stores: [] as unknown[],
  catalog: [] as CatalogPlacement[],
  names: {} as Record<string, string>,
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
    pendingMutations: pending,
    useMemberNames: () => ({ data: state.names }),
    usePlanItems: () => {
      const [, bump] = useReducer((n: number) => n + 1, 0);
      useEffect(() => {
        itemListeners.add(bump);
        return () => void itemListeners.delete(bump);
      }, []);
      return { data: state.items, isPending: false, isError: false, refetch: vi.fn() };
    },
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
  usePlanDefaults: () => ({ data: { weekStartDow: 0 }, isPending: false }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' }, isPending: false }),
  useSession: () => ({ user: { id: 'me' } }),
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
  pending.clear();
  toasts.toast.mockReset();
  state.names = { me: 'Will', them: 'Sam' };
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
    .getAllByText(/Produce|Dairy & Eggs/, { selector: 'button span' })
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
  expect(mutations.toggleChecked).toHaveBeenCalledWith(
    { id: 'onion', value: true },
    expect.anything(),
  );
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

// ---- #144, docs/specs/144-live-list-motion.md ----

const HOLD_OWN = 550;
const HOLD_PARTNER = 1300;
const MOVE = 850;

/** The rows of one aisle, top to bottom, as the document has them. */
const aisle = (category: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-aisle]')].find(
    (el) => el.dataset.aisle === category,
  )!;
const rowsOf = (category: string) =>
  [...aisle(category).querySelectorAll<HTMLElement>('[data-row-id]')].map((el) => el.dataset.rowId);
const row = (id: string) =>
  document.querySelector(`[data-aisle] [data-row-id="${id}"]`) as HTMLElement;
const header = (category: string) =>
  aisle(category).querySelector('button[aria-expanded]') as HTMLButtonElement;

/** A new version of the list reaching the screen, however it got there. */
function land(change: (items: ShopItem[]) => ShopItem[]) {
  state.items = change(state.items);
  act(() => itemListeners.forEach((bump) => bump()));
}
const setChecked = (id: string, value: boolean) => (items: ShopItem[]) =>
  items.map((i) => (i.id === id ? { ...i, is_checked: value } : i));
/** What a tap does before it is saved: the write is pending, the cache already changed. */
function tapLands(id: string, value: boolean) {
  pending.set(id, 1);
  land(setChecked(id, value));
}

function produce() {
  state.items = [
    item({ id: 'a', name: 'Apples', category: 'Produce', position: 1 }),
    item({ id: 'b', name: 'Bananas', category: 'Produce', position: 2 }),
    item({ id: 'c', name: 'Carrots', category: 'Produce', position: 3 }),
    item({ id: 'x', name: 'Xigua', category: 'Produce', position: 4, is_checked: true }),
    item({ id: 'milk', name: 'Milk', category: 'Dairy & Eggs', position: 5 }),
  ];
}

test('your own check-off holds the row, then carries it to its sorted slot', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'c', 'x']);

    tapLands('a', true);
    // Ticked at once, with the pop, but still in its old slot. No wash: it is yours.
    expect(within(row('a')).getByRole('checkbox').getAttribute('aria-checked')).toBe('true');
    expect(row('a').hasAttribute('data-ticked')).toBe(true);
    expect(row('a').hasAttribute('data-wash')).toBe(false);
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'c', 'x']);

    act(() => vi.advanceTimersByTime(HOLD_OWN - 1));
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'c', 'x']);
    act(() => vi.advanceTimersByTime(1));
    // A real reorder, so the document order is the visual order; the row being
    // carried is marked, and unmarked once it is set down.
    expect(rowsOf('Produce')).toEqual(['b', 'c', 'a', 'x']);
    expect(row('a').hasAttribute('data-lift')).toBe(true);
    act(() => vi.advanceTimersByTime(MOVE));
    expect(row('a').hasAttribute('data-lift')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test("a partner's check-off washes the row olive and holds it longer, with no name", () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    // No write of ours is pending for it: it came from the other phone.
    land(setChecked('b', true));
    expect(row('b').dataset.wash).toBe('olive');
    expect(row('b').querySelector('.list-initial')).toBeNull();
    expect(toasts.toast).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(HOLD_OWN));
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'c', 'x']);
    act(() => vi.advanceTimersByTime(HOLD_PARTNER - HOLD_OWN));
    expect(rowsOf('Produce')).toEqual(['a', 'c', 'b', 'x']);
    expect(row('b').hasAttribute('data-wash')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test("a check-off that fails to save is put back as yours, not the partner's", () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    fireEvent.click(within(row('a')).getByRole('checkbox'));
    tapLands('a', true);
    // The write fails. The rollback reaches the screen only after the write
    // has stopped counting as pending.
    pending.delete('a');
    mutations.toggleChecked.mock.calls[0]![1].onError();
    land(setChecked('a', false));
    expect(row('a').hasAttribute('data-wash')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test('a row that would land where it already is is never lifted', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    // c is the last unchecked row, directly above the checked ones.
    tapLands('c', true);
    act(() => vi.advanceTimersByTime(HOLD_OWN));
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'c', 'x']);
  } finally {
    vi.useRealTimers();
  }
});

test('other rows answer at once while one is held, each on its own clock', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    tapLands('a', true);
    act(() => vi.advanceTimersByTime(300));
    fireEvent.click(screen.getByText('Bananas'));
    expect(mutations.toggleChecked).toHaveBeenLastCalledWith(
      { id: 'b', value: true },
      expect.anything(),
    );
    tapLands('b', true);

    act(() => vi.advanceTimersByTime(HOLD_OWN - 300));
    // a's hold is up; b's is not.
    expect(rowsOf('Produce')).toEqual(['b', 'c', 'a', 'x']);
    act(() => vi.advanceTimersByTime(300));
    expect(rowsOf('Produce')).toEqual(['c', 'a', 'b', 'x']);
  } finally {
    vi.useRealTimers();
  }
});

test('tapping a held row again leaves it where it is', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    tapLands('a', true);
    act(() => vi.advanceTimersByTime(200));
    tapLands('a', false);
    act(() => vi.advanceTimersByTime(HOLD_OWN * 2));
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'c', 'x']);
    expect(row('a').hasAttribute('data-lift')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

test('tapping a row again while it is being carried sends it straight back', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    tapLands('a', true);
    act(() => vi.advanceTimersByTime(HOLD_OWN + 200));
    expect(rowsOf('Produce')).toEqual(['b', 'c', 'a', 'x']);
    // Mid-flight: the new state wins now, with no second hold.
    tapLands('a', false);
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'c', 'x']);
    expect(row('a').hasAttribute('data-lift')).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("a partner's new row is blush with their initial; out of view, a message says so", () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    // jsdom lays nothing out: every row reports a zero box, which is not in view.
    land((items) => [
      ...items,
      item({ id: 'limes', name: 'Limes', category: 'Produce', position: 2.5, added_by: 'them' }),
    ]);
    expect(rowsOf('Produce')).toEqual(['a', 'b', 'limes', 'c', 'x']);
    expect(row('limes').dataset.wash).toBe('blush');
    expect(row('limes').querySelector('.list-initial')?.textContent).toBe('S');
    expect(toasts.toast).toHaveBeenCalledWith('Sam added Limes', expect.anything());

    act(() => vi.advanceTimersByTime(3000));
    expect(row('limes').hasAttribute('data-wash')).toBe(false);
    expect(row('limes').querySelector('.list-initial')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

test("a partner's new row that lands in view shows no message", () => {
  produce();
  const box = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue({ top: 200, bottom: 252 } as DOMRect);
  try {
    renderAt('/plan/2026-09-13/shop?store=winco');
    land((items) => [
      ...items,
      item({ id: 'limes', name: 'Limes', category: 'Produce', added_by: 'them' }),
    ]);
    expect(row('limes').dataset.wash).toBe('blush');
    expect(toasts.toast).not.toHaveBeenCalled();
  } finally {
    box.mockRestore();
  }
});

test("your own new row, and one you put back, are not treated as the partner's", () => {
  produce();
  renderAt('/plan/2026-09-13/shop?store=winco');
  land((items) => [
    ...items,
    item({ id: 'mine', name: 'Mint', category: 'Produce', added_by: 'me' }),
    item({ id: 'generated', name: 'Garlic', category: 'Produce', added_by: null }),
  ]);
  expect(row('mine').hasAttribute('data-wash')).toBe(false);
  expect(row('generated').hasAttribute('data-wash')).toBe(false);
  expect(toasts.toast).not.toHaveBeenCalled();
});

test("a quick-add that un-ticks a row on the list is yours, not the partner's", () => {
  produce();
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.change(screen.getByLabelText('Add something to Winco'), { target: { value: 'xigua' } });
  fireEvent.submit(screen.getByLabelText('Add something to Winco'));
  expect(mutations.quickAdd.mock.calls[0]![0]).toMatchObject({ mergeItemId: 'x' });
  // The RPC un-ticks it and the refetch brings that back, with nothing pending.
  land(setChecked('x', false));
  expect(row('x').hasAttribute('data-wash')).toBe(false);
});

test('an aisle folds away from its header, says what is left, and opens again', () => {
  produce();
  renderAt('/plan/2026-09-13/shop?store=winco');
  const button = header('Produce');
  expect(button.getAttribute('aria-expanded')).toBe('true');
  expect(button.className).toContain('min-h-12');

  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(button.textContent).toContain('3 left');
  expect(aisle('Produce').querySelector('.aisle-fold')?.hasAttribute('data-folded')).toBe(true);
  // The other aisle is untouched.
  expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('true');

  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  expect(button.textContent).not.toContain('left');
});

test('a folded aisle counts what has needed buying since, and opening it clears the count', () => {
  produce();
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(header('Produce'));
  expect(aisle('Produce').querySelector('.sr-only')).toBeNull();

  // The partner adds one and un-ticks another. No message: the badge says it.
  land((items) => [
    ...setChecked('x', false)(items),
    item({ id: 'limes', name: 'Limes', category: 'Produce', added_by: 'them' }),
  ]);
  expect(header('Produce').getAttribute('aria-expanded')).toBe('false');
  expect(aisle('Produce').querySelector('.sr-only')?.textContent).toBe('2 new items');
  expect(header('Produce').textContent).toContain('5 left');
  expect(toasts.toast).not.toHaveBeenCalled();

  // One of them is ticked off again: the count drops.
  land(setChecked('limes', true));
  expect(aisle('Produce').querySelector('.sr-only')?.textContent).toBe('1 new item');
  // And the other is deleted: the badge goes.
  land((items) => items.filter((i) => i.id !== 'x'));
  expect(aisle('Produce').querySelector('.sr-only')).toBeNull();

  land((items) => [...items, item({ id: 'kale', name: 'Kale', category: 'Produce' })]);
  expect(aisle('Produce').querySelector('.sr-only')?.textContent).toBe('1 new item');
  fireEvent.click(header('Produce'));
  expect(aisle('Produce').querySelector('.sr-only')).toBeNull();
});

test('folded aisles and their counts come back after a reload, for that week only', () => {
  produce();
  renderAt('/plan/2026-09-13/shop?store=winco');
  fireEvent.click(header('Produce'));
  land((items) => [...items, item({ id: 'kale', name: 'Kale', category: 'Produce' })]);
  cleanup();

  renderAt('/plan/2026-09-13/shop?store=winco');
  expect(header('Produce').getAttribute('aria-expanded')).toBe('false');
  expect(aisle('Produce').querySelector('.sr-only')?.textContent).toBe('1 new item');
  expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('true');
  cleanup();

  // Next week is another plan: everything starts open.
  state.plan = { ...(state.plan as object), id: 'p2', week_start: '2026-09-20' };
  renderAt('/plan/2026-09-20/shop?store=winco');
  expect(header('Produce').getAttribute('aria-expanded')).toBe('true');
});

test('Minimize all folds every aisle, then reads Open all and clears the counts', () => {
  produce();
  renderAt('/plan/2026-09-13/shop?store=winco');
  const all = screen.getByRole('button', { name: 'Minimize all' });
  expect(all.className).toContain('min-h-12');
  fireEvent.click(all);
  expect(header('Produce').getAttribute('aria-expanded')).toBe('false');
  expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('false');

  land((items) => [...items, item({ id: 'kale', name: 'Kale', category: 'Produce' })]);
  expect(aisle('Produce').querySelector('.sr-only')?.textContent).toBe('1 new item');

  fireEvent.click(screen.getByRole('button', { name: 'Open all' }));
  expect(header('Produce').getAttribute('aria-expanded')).toBe('true');
  expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('true');
  expect(aisle('Produce').querySelector('.sr-only')).toBeNull();
  expect(screen.getByRole('button', { name: 'Minimize all' })).toBeTruthy();
});

test('a done aisle folds itself once its last row has settled, and stays open if opened by hand', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    tapLands('milk', true);
    // Held, then its move, then half a second: not before.
    act(() => vi.advanceTimersByTime(HOLD_OWN + MOVE));
    expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('true');
    act(() => vi.advanceTimersByTime(1000));
    expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('false');
    expect(header('Dairy & Eggs').textContent).toContain('Done');

    // Opened to look: it does not fold itself again just for being done.
    fireEvent.click(header('Dairy & Eggs'));
    act(() => vi.advanceTimersByTime(5000));
    expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('true');

    // It gains a row, and that row is ticked off: now it does.
    land((items) => [...items, item({ id: 'eggs', name: 'Eggs', category: 'Dairy & Eggs' })]);
    tapLands('eggs', true);
    // In steps: the aisle looks at what is on screen, and inside one act()
    // nothing is rendered between timers.
    act(() => vi.advanceTimersByTime(HOLD_OWN + MOVE));
    act(() => vi.advanceTimersByTime(1000));
    expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('false');
  } finally {
    vi.useRealTimers();
  }
});

test('a week whose aisle is already done does not fold it on arrival', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    // Next week has the same aisles, with Dairy already ticked off.
    state.plan = {
      id: 'p2',
      week_start: '2026-09-20',
      status: 'shopping',
      generated_at: '2026-09-01T00:00:00Z',
    };
    state.items = state.items.map((i) => (i.id === 'milk' ? { ...i, is_checked: true } : i));
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    act(() => vi.advanceTimersByTime(HOLD_OWN + MOVE));
    act(() => vi.advanceTimersByTime(2000));
    expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('true');
  } finally {
    vi.useRealTimers();
  }
});

test('a done aisle that gains a row before it folds stays open', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    tapLands('milk', true);
    act(() => vi.advanceTimersByTime(HOLD_OWN));
    land((items) => [...items, item({ id: 'eggs', name: 'Eggs', category: 'Dairy & Eggs' })]);
    act(() => vi.advanceTimersByTime(5000));
    expect(header('Dairy & Eggs').getAttribute('aria-expanded')).toBe('true');
  } finally {
    vi.useRealTimers();
  }
});

test('a write of yours that never comes back does not hide the partner for good', () => {
  vi.useFakeTimers();
  try {
    produce();
    renderAt('/plan/2026-09-13/shop?store=winco');
    // The quick-add that would un-tick Xigua fails: nothing arrives.
    fireEvent.change(screen.getByLabelText('Add something to Winco'), {
      target: { value: 'xigua' },
    });
    fireEvent.submit(screen.getByLabelText('Add something to Winco'));
    act(() => vi.advanceTimersByTime(15_000));
    // Later the partner un-ticks it: that is theirs.
    land(setChecked('x', false));
    expect(row('x').dataset.wash).toBe('olive');
  } finally {
    vi.useRealTimers();
  }
});
