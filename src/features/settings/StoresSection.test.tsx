// #97: renaming is this dialog's only job, so it opens with its field focused.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { RenameDialog, StoresSection } from './StoresSection';

const plan = vi.hoisted(() => ({ current: { data: null as unknown } }));
vi.mock('./planApi', () => ({ useHouseholdPlan: () => plan.current }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1' } }),
}));
vi.mock('./storesApi', () => {
  const idle = () => ({ mutate: vi.fn(), isPending: false });
  return {
    useStores: () => ({
      isPending: false,
      data: [
        { id: 's1', name: 'Winco', position: 0, is_default: true, aisle_order: [] },
        { id: 's2', name: 'Costco', position: 1, is_default: false, aisle_order: [] },
      ],
    }),
    useAddStore: idle,
    useRenameStore: idle,
    useMoveStore: idle,
    useSetDefaultStore: idle,
    useDeleteStore: idle,
    useSetAisleOrder: idle,
  };
});

afterEach(cleanup);

const limits = { recipes: 20, imports: 5, stores: 2, members: 2 };
const usage = { recipes: 0, imports: 0, stores: 2, members: 1 };

test('#146: a free household at its two stores sees the limit in place of the add form', () => {
  plan.current = { data: { plan: 'free', limits, usage } };
  render(<StoresSection />);
  expect(screen.getByText(/The free plan has 2 stores\./)).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: 'New store name' })).toBeNull();
});

test('#146: a premium household with two stores can add another', () => {
  plan.current = { data: { plan: 'premium', limits, usage } };
  render(<StoresSection />);
  expect(screen.getByRole('textbox', { name: 'New store name' })).toBeTruthy();
});

test('Rename store opens with the name field focused, ready to type', () => {
  render(
    <RenameDialog
      store={{ id: 's1', name: 'Winco', position: 0, is_default: true, aisle_order: [] }}
      onClose={vi.fn()}
      onSave={vi.fn()}
      saving={false}
    />,
  );
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Store name' }));
});
