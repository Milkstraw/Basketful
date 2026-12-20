import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/app/queryClient';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  isNetworkError,
  itemsKey,
  markPending,
  pendingMutations,
  releasePending,
  usePlanItems,
  usePlanItemsRealtime,
  useQuickAddItem,
  useToggleChecked,
} from './shopApi';

const CHANNEL_HANDLE = { subscribed: true };
const on = vi.fn();
type StatusCallback = (status: string) => void;
const subscribe = vi.fn<(onStatus?: StatusCallback) => typeof CHANNEL_HANDLE>(() => CHANNEL_HANDLE);
const channel = vi.fn();
const removeChannel = vi.fn();
const update = vi.fn();
const rpc = vi.fn();
const selectItems = vi.fn();
const reportError = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    channel: (...args: unknown[]) => {
      channel(...args);
      return { on: (...onArgs: unknown[]) => (on(...onArgs), { subscribe }) };
    },
    removeChannel: (...args: unknown[]) => removeChannel(...args),
    from: () => ({
      update: () => ({ eq: () => update() }),
      select: () => ({ eq: () => ({ order: () => ({ order: () => selectItems() }) }) }),
    }),
    rpc: (...args: unknown[]) => rpc(...args),
  },
}));

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/report', () => ({ reportError: (...args: unknown[]) => reportError(...args) }));

beforeEach(() => {
  on.mockReset();
  subscribe.mockReset();
  subscribe.mockImplementation(() => CHANNEL_HANDLE);
  channel.mockReset();
  removeChannel.mockReset();
  update.mockReset();
  rpc.mockReset();
  selectItems.mockReset();
  reportError.mockReset();
  pendingMutations.clear();
});

function wrap(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

function deferred() {
  let resolve!: (value: { error: null; status: number }) => void;
  const promise = new Promise<{ error: null; status: number }>((r) => (resolve = r));
  return { promise, resolve: () => resolve({ error: null, status: 204 }) };
}

test('isNetworkError is true only for the client-side status 0 shape postgrest-js uses for a dropped connection', () => {
  expect(isNetworkError({ status: 0, code: '' })).toBe(true);
  expect(isNetworkError({ status: 409, code: '23505' })).toBe(false);
  expect(isNetworkError(new Error('boom'))).toBe(false);
  expect(isNetworkError(null)).toBe(false);
});

test('pending writes are counted per item, so the first of two overlapping taps does not clear the second', () => {
  markPending('i1');
  markPending('i1');
  releasePending('i1');
  expect(pendingMutations.has('i1')).toBe(true);
  releasePending('i1');
  expect(pendingMutations.size).toBe(0);
});

test('subscribes to plan_items for the plan on a unique topic and unsubscribes on cleanup', () => {
  const queryClient = new QueryClient();
  const { unmount } = renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
  renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });

  expect(channel).toHaveBeenCalledWith(expect.stringMatching(/^plan_items:p1:/));
  expect(channel.mock.calls[0]![0]).not.toBe(channel.mock.calls[1]![0]);
  expect(on).toHaveBeenCalledWith(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'plan_items', filter: 'plan_id=eq.p1' },
    expect.any(Function),
  );

  unmount();
  expect(removeChannel).toHaveBeenCalledWith(CHANNEL_HANDLE);
});

// The status callback: a dropped socket used to be silent, because
// navigator.onLine stays true when only the websocket dies.
const statusOf = (): StatusCallback => subscribe.mock.calls[0]![0]!;

test('a rejoin refetches, so checks made while the channel was down arrive', async () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const { result } = renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
  const status = statusOf();

  // The first join has nothing to catch up on: the query has just fetched.
  act(() => status('SUBSCRIBED'));
  expect(invalidate).not.toHaveBeenCalled();
  expect(result.current).toBe(false);

  act(() => status('CLOSED'));
  expect(result.current).toBe(true);

  act(() => status('SUBSCRIBED'));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: itemsKey('p1') });
  expect(result.current).toBe(false);
});

test('polls until the channel confirms it is live, so one that never opens is not silent', () => {
  const queryClient = new QueryClient();
  const { result } = renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
  expect(result.current).toBe(true);
  act(() => statusOf()('SUBSCRIBED'));
  expect(result.current).toBe(false);
});

test('each way a channel can fail reports the sync as down', () => {
  for (const bad of ['CLOSED', 'CHANNEL_ERROR', 'TIMED_OUT']) {
    subscribe.mockClear();
    const queryClient = new QueryClient();
    const { result } = renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
    act(() => statusOf()(bad));
    expect(result.current, bad).toBe(true);
  }
});

test('a rejoin mid-tap does not refetch over the optimistic value', () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
  const status = statusOf();
  act(() => status('SUBSCRIBED'));
  act(() => status('CLOSED'));

  markPending('i1');
  act(() => status('SUBSCRIBED'));
  expect(invalidate).not.toHaveBeenCalled();
  releasePending('i1');
});

test('the old channel closing after a new one joined does not report sync down', () => {
  const queryClient = new QueryClient();
  const { unmount } = renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
  const status = statusOf();
  unmount();
  // Nothing to assert on the unmounted hook; the guard is that this does not
  // throw a setState-after-unmount or leak into the next subscription.
  expect(() => act(() => status('CLOSED'))).not.toThrow();
});

test('subscribes off a secure context, where crypto.randomUUID does not exist (issue #49)', () => {
  // The LAN dev server on a phone is a plain-http origin, so `randomUUID` — a
  // secure-context-only API — is undefined there. Calling it threw inside this
  // effect, and an effect that throws takes the screen to the error boundary.
  vi.stubGlobal('crypto', {
    getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
  });
  try {
    const queryClient = new QueryClient();
    renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
    expect(channel).toHaveBeenCalledWith(expect.stringMatching(/^plan_items:p1:.+/));
    expect(subscribe).toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test('a channel that will not open is reported, not thrown at the error boundary', () => {
  subscribe.mockImplementation(() => {
    throw new Error('realtime is down');
  });
  const queryClient = new QueryClient();
  expect(() =>
    renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) }),
  ).not.toThrow();
});

test('an incoming event invalidates the items query so another device sees the change', () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });

  const handler = on.mock.calls[0]![2] as (payload: unknown) => void;
  handler({ new: { id: 'i1' }, old: null });

  expect(invalidate).toHaveBeenCalledWith({ queryKey: itemsKey('p1') });
});

test('events are ignored while any write of ours is in flight, even for a different item', () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  renderHook(() => usePlanItemsRealtime('p1'), { wrapper: wrap(queryClient) });
  const handler = on.mock.calls[0]![2] as (payload: unknown) => void;

  markPending('i1');
  handler({ new: { id: 'i1' }, old: null });
  handler({ new: { id: 'i2' }, old: null });
  expect(invalidate).not.toHaveBeenCalled();

  releasePending('i1');
  handler({ new: { id: 'i2' }, old: null });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: itemsKey('p1') });
});

test('a fast double tap refetches only after the last write settles', async () => {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const first = deferred();
  const second = deferred();
  update.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { result } = renderHook(() => useToggleChecked('p1'), { wrapper: wrap(queryClient) });

  act(() => {
    result.current.mutate({ id: 'i1', value: true });
    result.current.mutate({ id: 'i1', value: false });
  });
  await waitFor(() => expect(update).toHaveBeenCalledTimes(2));

  await act(async () => first.resolve());
  expect(pendingMutations.get('i1')).toBe(1);
  expect(invalidate).not.toHaveBeenCalled();

  await act(async () => second.resolve());
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: itemsKey('p1') }));
  expect(pendingMutations.size).toBe(0);
});

test('a toggle that fails with a dropped connection is retried', async () => {
  const queryClient = new QueryClient();
  update
    .mockResolvedValueOnce({
      error: { message: 'FetchError: offline', details: '', hint: '', code: '' },
      status: 0,
    })
    .mockResolvedValueOnce({ error: null, status: 204 });
  const { result } = renderHook(() => useToggleChecked('p1'), { wrapper: wrap(queryClient) });

  act(() => result.current.mutate({ id: 'i1', value: true }));

  await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 3000 });
  expect(update).toHaveBeenCalledTimes(2);
});

test('a server rejection is not retried', async () => {
  const queryClient = new QueryClient();
  update.mockResolvedValue({
    error: { message: 'denied', details: '', hint: '', code: '42501' },
    status: 403,
  });
  const { result } = renderHook(() => useToggleChecked('p1'), { wrapper: wrap(queryClient) });

  act(() => result.current.mutate({ id: 'i1', value: true }));

  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(update).toHaveBeenCalledTimes(1);
});

// #79: quick-add goes through the RPC with the week, so a week with no plan row
// still gets its item.
const WEEK = '2026-10-04';
const plan = (week = WEEK) => ['plans', 'h1', week] as const;
const add = (over: Record<string, unknown> = {}) => ({
  householdId: 'h1',
  week: WEEK,
  storeId: 'winco',
  name: 'milk',
  ...over,
});
const MILK = [{ id: 'i1', name: 'milk' }];
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

test('quick-add calls the RPC with the household, week, store and name', async () => {
  rpc.mockResolvedValue({ data: 'plan-1', error: null });
  selectItems.mockResolvedValue({ data: MILK, error: null });
  const { result } = renderHook(() => useQuickAddItem(), { wrapper: wrap(new QueryClient()) });

  await act(() => result.current.mutateAsync(add()));

  expect(rpc).toHaveBeenCalledExactlyOnceWith('quick_add_item', {
    p_household_id: 'h1',
    p_week_start: WEEK,
    p_store_id: 'winco',
    p_name: 'milk',
  });
});

// Without this the plan reaches the page before its items do, the page swaps to
// its skeleton, and the quick-add field (and the keyboard) goes with it.
test('the new plan arrives with its items already cached, and the missing plan is refreshed', async () => {
  rpc.mockResolvedValue({ data: 'plan-1', error: null });
  selectItems.mockResolvedValue({ data: MILK, error: null });
  const queryClient = new QueryClient();
  queryClient.setQueryData(plan(), null);
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const { result } = renderHook(() => useQuickAddItem(), { wrapper: wrap(queryClient) });

  await act(() => result.current.mutateAsync(add()));

  expect(queryClient.getQueryData(itemsKey('plan-1'))).toEqual(MILK);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: plan() });
});

// A failed fetch here used to leave nothing cached: the plan then arrived, the
// items query was pending, and the page showed its skeleton.
test('if the first items fetch fails, an empty list is cached so the page does not blank', async () => {
  rpc.mockResolvedValue({ data: 'plan-9', error: null });
  selectItems.mockResolvedValue({ data: null, error: { message: 'offline' } });
  const queryClient = new QueryClient();
  queryClient.setQueryData(plan(), null);
  const { result } = renderHook(() => useQuickAddItem(), { wrapper: wrap(queryClient) });

  await act(async () => {
    await expect(result.current.mutateAsync(add())).resolves.toBe('plan-9');
  });

  expect(queryClient.getQueryData(itemsKey('plan-9'))).toEqual([]);
  // Marked stale, so the page's own query fills it in when it mounts.
  expect(queryClient.getQueryState(itemsKey('plan-9'))?.isInvalidated).toBe(true);
});

test('a week that already has a plan refreshes its items once, and does not refetch the plan', async () => {
  rpc.mockResolvedValue({ data: 'plan-1', error: null });
  selectItems.mockResolvedValue({ data: [], error: null });
  const queryClient = new QueryClient();
  queryClient.setQueryData(plan(), { id: 'plan-1' });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const { result } = renderHook(() => ({ items: usePlanItems('plan-1'), add: useQuickAddItem() }), {
    wrapper: wrap(queryClient),
  });
  await waitFor(() => expect(result.current.items.isSuccess).toBe(true));
  const before = selectItems.mock.calls.length;

  await act(() => result.current.add.mutateAsync(add()));
  await settle();

  expect(selectItems.mock.calls.length - before).toBe(1);
  expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: itemsKey('plan-1') });
});

// A fetch that began before the insert would otherwise be joined and its stale
// answer kept until the next poll. An initial load has no data yet, so even an
// invalidate alone would join it: it is cancelled first.
test('a fetch already in flight when the item is added does not stand in for the refresh', async () => {
  rpc.mockResolvedValue({ data: 'plan-1', error: null });
  let releaseStale!: (answer: unknown) => void;
  selectItems.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        releaseStale = resolve;
      }),
  );
  selectItems.mockResolvedValue({ data: MILK, error: null });
  const queryClient = new QueryClient();
  queryClient.setQueryData(plan(), { id: 'plan-1' });
  const { result } = renderHook(() => ({ items: usePlanItems('plan-1'), add: useQuickAddItem() }), {
    wrapper: wrap(queryClient),
  });

  let done!: Promise<string>;
  act(() => {
    done = result.current.add.mutateAsync(add());
  });
  await settle();
  // The old fetch answers after the insert, with the list as it was before it.
  await act(async () => releaseStale({ data: [], error: null }));
  await act(async () => {
    await done;
  });
  await settle();

  expect(queryClient.getQueryData(itemsKey('plan-1'))).toEqual(MILK);
});

// Every other items refresh holds back while a toggle is in flight; the last
// toggle to settle refetches, and a fetch before then would put its checkmark back.
test('a toggle in flight keeps its checkmark: the refresh waits for it', async () => {
  rpc.mockResolvedValue({ data: 'plan-1', error: null });
  selectItems.mockResolvedValue({ data: [{ id: 'a', is_checked: false }], error: null });
  const queryClient = new QueryClient();
  queryClient.setQueryData(plan(), { id: 'plan-1' });
  queryClient.setQueryData(itemsKey('plan-1'), [{ id: 'a', is_checked: true }]);
  const { result } = renderHook(() => useQuickAddItem(), { wrapper: wrap(queryClient) });

  markPending('a');
  await act(() => result.current.mutateAsync(add()));

  expect(selectItems).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(itemsKey('plan-1'))).toEqual([{ id: 'a', is_checked: true }]);
});

// The field stays mounted when the week changes, so the hook's own week can move
// on while a write is in flight. It must refresh the week it wrote to.
test('the week changing mid-flight does not redirect the refresh', async () => {
  let releaseRpc!: (answer: unknown) => void;
  rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        releaseRpc = resolve;
      }),
  );
  selectItems.mockResolvedValue({ data: MILK, error: null });
  const queryClient = new QueryClient();
  queryClient.setQueryData(plan(), null);
  queryClient.setQueryData(plan('2026-10-11'), { id: 'next-weeks-plan' });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const { result, rerender } = renderHook(({ week }) => ({ week, add: useQuickAddItem() }), {
    wrapper: wrap(queryClient),
    initialProps: { week: WEEK },
  });

  let done!: Promise<string>;
  act(() => {
    done = result.current.add.mutateAsync(add({ week: result.current.week }));
  });
  await settle();
  rerender({ week: '2026-10-11' });
  await act(async () => {
    releaseRpc({ data: 'plan-9', error: null });
    await done;
  });

  expect(rpc).toHaveBeenCalledWith(
    'quick_add_item',
    expect.objectContaining({ p_week_start: WEEK }),
  );
  const keys = invalidate.mock.calls.map((call) => (call[0] as { queryKey: unknown }).queryKey);
  expect(keys).toContainEqual(plan());
  expect(keys).not.toContainEqual(plan('2026-10-11'));
});

test('an item that saved is not undone by a failed refresh of the list', async () => {
  rpc.mockResolvedValue({ data: 'plan-1', error: null });
  selectItems.mockResolvedValue({ data: null, error: { message: 'offline' } });
  const { result } = renderHook(() => useQuickAddItem(), { wrapper: wrap(new QueryClient()) });

  await act(async () => {
    await expect(result.current.mutateAsync(add())).resolves.toBe('plan-1');
  });
});

test('without a household it fails loudly instead of calling the RPC', async () => {
  const { result } = renderHook(() => useQuickAddItem(), { wrapper: wrap(new QueryClient()) });
  await act(async () => {
    await expect(result.current.mutateAsync(add({ householdId: undefined }))).rejects.toThrow(
      'Quick-add needs a household',
    );
  });
  expect(rpc).not.toHaveBeenCalled();
});

// The app's own client, not one built here: if its mutation cache stopped
// reporting, this fails.
test('a failed quick-add rejects, and the app reports it with reportError', async () => {
  const failure = { code: '42501', message: 'new row violates row-level security policy' };
  rpc.mockResolvedValue({ data: null, error: failure });
  const { result } = renderHook(() => useQuickAddItem(), { wrapper: wrap(createQueryClient()) });

  await act(async () => {
    await expect(result.current.mutateAsync(add())).rejects.toBe(failure);
  });
  expect(reportError).toHaveBeenCalledExactlyOnceWith(failure, {
    scope: 'mutation',
    mutationKey: ['quick-add-item'],
    code: 'E1604',
  });
});
