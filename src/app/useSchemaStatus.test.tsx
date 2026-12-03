import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { resetSchemaReports, useSchemaStatus } from './useSchemaStatus';

const state = vi.hoisted(() => ({
  answer: { data: null, error: null } as {
    data: { schema_version: number } | null;
    error: { code: string; message: string } | null;
  },
  maybeSingle: vi.fn(),
  reportError: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ maybeSingle: state.maybeSingle }) }) },
}));
vi.mock('@/lib/report', () => ({ reportError: state.reportError }));

const database = (n: number) => ({ data: { schema_version: n }, error: null });
const failure = (code: string, message = 'boom') => ({ data: null, error: { code, message } });

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  client = new QueryClient();
  resetSchemaReports();
  state.maybeSingle.mockImplementation(() => Promise.resolve(state.answer));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function status(expected = 33) {
  const { result } = renderHook(() => useSchemaStatus(expected), { wrapper });
  expect(result.current).toBe('checking');
  await waitFor(() => expect(result.current).not.toBe('checking'));
  return result.current;
}

test('every migration applied: ok, and nothing is reported', async () => {
  state.answer = database(33);
  expect(await status()).toBe('ok');
  expect(state.reportError).not.toHaveBeenCalled();
});

test('a database one behind: behind, with one report naming both numbers', async () => {
  state.answer = database(32);
  expect(await status()).toBe('behind');
  expect(state.reportError).toHaveBeenCalledOnce();
  const [error, context] = state.reportError.mock.calls[0]!;
  expect((error as Error).message).toContain('expects 33');
  expect((error as Error).message).toContain('reports 32');
  expect(context).toEqual({ scope: 'schema-version', expected: 33, database: 32, code: 'E1004' });
});

test('the report happens once per session, however often it is asked again', async () => {
  state.answer = database(32);
  expect(await status()).toBe('behind');
  cleanup();
  const { result } = renderHook(() => useSchemaStatus(33), { wrapper });
  await waitFor(() => expect(state.maybeSingle).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(result.current).toBe('behind'));
  expect(state.reportError).toHaveBeenCalledOnce();
});

test('once the owner applies the migration, asking again clears it', async () => {
  state.answer = database(32);
  expect(await status()).toBe('behind');
  cleanup();

  state.answer = database(33);
  const { result } = renderHook(() => useSchemaStatus(33), { wrapper });
  await waitFor(() => expect(result.current).toBe('ok'));
  expect(state.reportError).toHaveBeenCalledOnce();
});

test('a database ahead of the build says nothing', async () => {
  state.answer = database(40);
  expect(await status()).toBe('ok');
  expect(state.reportError).not.toHaveBeenCalled();
});

test.each([
  ['the table is missing', failure('PGRST205', "Could not find the table 'public.schema_info'")],
  ['it cannot be read', failure('42501', 'permission denied for table schema_info')],
  ['it has no row', { data: null, error: null }],
])(
  '%s: behind, without crashing, and the report says there is no schema_info',
  async (_, answer) => {
    state.answer = answer as typeof state.answer;
    expect(await status()).toBe('behind');
    expect(state.reportError).toHaveBeenCalledOnce();
    const [error, context] = state.reportError.mock.calls[0]!;
    expect((error as Error).message).toContain('expects 33');
    expect((error as Error).message).toContain('no schema_info');
    expect(context).toMatchObject({ expected: 33, database: null });
  },
);

test('a request that got no answer is unknown: no banner, no report, asked again later', async () => {
  state.answer = failure('', 'TypeError: Failed to fetch');
  expect(await status()).toBe('unknown');
  expect(state.reportError).not.toHaveBeenCalled();

  // The app comes back into view: unknown is stale straight away, so it asks again.
  state.answer = database(33);
  const { result } = renderHook(() => useSchemaStatus(33), { wrapper });
  await waitFor(() => expect(result.current).toBe('ok'));
  expect(state.maybeSingle).toHaveBeenCalledTimes(2);
});

test('a current database is not asked again in the same session', async () => {
  state.answer = database(33);
  expect(await status()).toBe('ok');
  const { result } = renderHook(() => useSchemaStatus(33), { wrapper });
  expect(result.current).toBe('ok');
  expect(state.maybeSingle).toHaveBeenCalledOnce();
});

test('a thrown request is unknown too', async () => {
  state.maybeSingle.mockRejectedValue(new TypeError('Failed to fetch'));
  expect(await status()).toBe('unknown');
  expect(state.reportError).not.toHaveBeenCalled();
});

// A restart, an expired session, a timeout, a paused project: the server
// answered, but not about the migrations. Calling any of them "behind" would
// send the owner to apply a migration that is already there.
test.each([
  ['the schema cache is still loading', 'PGRST002'],
  ['the session has expired', 'PGRST301'],
  ['the statement timed out', '57014'],
  ['there are too many connections', '53300'],
  ['the project is paused', '540'],
])('%s: unknown, not behind', async (_, code) => {
  state.answer = failure(code, 'something else');
  expect(await status()).toBe('unknown');
  expect(state.reportError).not.toHaveBeenCalled();
});
