// #146: Settings > Plan shows the plan, and on free what has been used.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { HouseholdPlan } from '@/lib/plan';

const plan = vi.hoisted(() => ({ current: { isPending: false, data: null as unknown } }));
vi.mock('./planApi', () => ({ useHouseholdPlan: () => plan.current }));

const { PlanSection } = await import('./PlanSection');

afterEach(cleanup);

const limits = { recipes: 20, imports: 5, stores: 2, members: 2 };

test('a free household sees each limit with its usage and what premium adds', () => {
  plan.current = {
    isPending: false,
    data: {
      plan: 'free',
      limits,
      usage: { recipes: 14, imports: 5, stores: 1, members: 2 },
    } satisfies HouseholdPlan,
  };
  render(<PlanSection />);
  expect(screen.getByText('Free.')).toBeTruthy();
  expect(screen.getByText('14 of 20 recipes')).toBeTruthy();
  expect(screen.getByText('5 of 5 imports this month')).toBeTruthy();
  expect(screen.getByText('1 of 2 stores')).toBeTruthy();
  expect(screen.getByText('2 of 2 members')).toBeTruthy();
  expect(screen.getByText('Premium adds')).toBeTruthy();
  expect(screen.getByText('Premium is not on sale yet.')).toBeTruthy();
});

test('a premium household sees no limits', () => {
  plan.current = {
    isPending: false,
    data: { plan: 'premium', limits, usage: { recipes: 80, imports: 9, stores: 3, members: 4 } },
  };
  render(<PlanSection />);
  expect(screen.getByText('Premium.')).toBeTruthy();
  expect(screen.queryByText(/of 20 recipes/)).toBeNull();
});
