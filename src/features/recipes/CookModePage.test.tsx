// #146: cook mode is part of premium. A free household opening it, from the
// Cook button or straight from the URL, sees the lock and a way to its plan.
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';

const plan = vi.hoisted(() => ({ current: { isPending: false, data: null as unknown } }));
vi.mock('@/features/settings/planApi', () => ({ useHouseholdPlan: () => plan.current }));
vi.mock('@/features/auth/AuthProvider', () => ({
  useSession: () => ({ user: { id: 'u1' } }),
  useHousehold: () => ({ data: { household_id: 'h1' } }),
}));
vi.mock('./detailApi', () => ({
  useRecipe: () => ({ isPending: true }),
  useViewPref: () => ({ isPending: true }),
  useIngredients: () => ({ data: undefined }),
}));
vi.mock('./stepLists', () => ({ NO_STEPS: [], useStepMatches: () => [] }));
vi.mock('@/lib/useWakeLock', () => ({ useWakeLock: () => undefined }));

const { CookModePage } = await import('./CookModePage');

afterEach(cleanup);

const limits = { recipes: 20, imports: 5, stores: 2, members: 2 };
const usage = { recipes: 0, imports: 0, stores: 1, members: 1 };

function open() {
  render(
    <MemoryRouter initialEntries={['/recipes/r1/cook?version=v1']}>
      <Routes>
        <Route path="/recipes/:id/cook" element={<CookModePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

test('a free household sees that cook mode is premium, with a link to its plan', () => {
  plan.current = { isPending: false, data: { plan: 'free', limits, usage } };
  open();
  expect(screen.getByText(/It is part of\s+premium\./)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'See your plan' }).getAttribute('href')).toBe(
    '/settings',
  );
});

test('a premium household gets cook mode, not the lock', () => {
  plan.current = { isPending: false, data: { plan: 'premium', limits, usage } };
  open();
  expect(screen.queryByText(/part of\s+premium/)).toBeNull();
});
