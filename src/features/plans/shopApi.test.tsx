import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, test, vi } from 'vitest';
import { isNetworkError, itemsKey, pendingMutationIds, usePlanItemsRealtime } from './shopApi';

const CHANNEL_HANDLE = { subscribed: true };
const on = vi.fn();
const subscribe = vi.fn(() => CHANNEL_HANDLE);
const channel = vi.fn();
const removeChannel = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    channel: (...args: unknown[]) => {
      channel(...args);
      return { on: (...onArgs: unknown[]) => (on(...onArgs), { subscribe }) };
    },
    removeChannel: (...args: unknown[]) => removeChannel(...args),
  },
}));

beforeEach(() => {
  on.mockReset();
  subscribe.mockReset();
  channel.mockReset();
  removeChannel.mockReset();
  pendingMutationIds.clear();
});

function wrap(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

test('isNetworkError is true only for the client-side status 0 shape postgrest-js uses for a dropped connection', () => {
  expect(isNetworkError({ status: 0, code: '' })).toBe(true);
  expect(isNetworkError({ status: 409, code: '23505' })).toBe(false);
  expect(isNetworkError(new Error('boom'))).toBe(false);
  expect(isNetworkError(null)).toBe(false);
});

test('subscribes to plan_items for the plan and unsubscribes on cleanup', () => {
  const queryClient = new QueryClient();
  const { unmount } = renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });

  expect(channel).toHaveBeenCalledWith('plan_items:p1');
  expect(on).toHaveBeenCalledWith(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'plan_items', filter: 'plan_id=eq.p1' },
    expect.any(Function),
  );

  unmount();
  expect(removeChannel).toHaveBeenCalledWith(CHANNEL_HANDLE);
});

test('an incoming event invalidates the items query so another device sees the change', () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });

  const handler = on.mock.calls[0]![2] as (payload: unknown) => void;
  handler({ new: { id: 'i1' }, old: null });

  expect(invalidate).toHaveBeenCalledWith({ queryKey: itemsKey('p1') });
});

test('an event for an item with a write of ours still in flight is ignored, so a fast double tap does not flicker', () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
  const handler = on.mock.calls[0]![2] as (payload: unknown) => void;

  pendingMutationIds.add('i1');
  handler({ new: { id: 'i1' }, old: null });
  expect(invalidate).not.toHaveBeenCalled();

  pendingMutationIds.delete('i1');
  handler({ new: { id: 'i1' }, old: null });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: itemsKey('p1') });
});
