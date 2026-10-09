// #70: the waiting screen asks a pending account for its name, once.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const db = vi.hoisted(() => ({ maybeSingle: vi.fn(), upsert: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: db.maybeSingle }) }),
      upsert: db.upsert,
    }),
  },
}));
vi.mock('./AuthProvider', () => ({
  useSession: () => ({ user: { id: 'u1', email: 'pat@example.com' } }),
  useApproval: () => ({ isPending: false, isError: false, data: false }),
  createHousehold: vi.fn(),
  signOut: vi.fn(),
}));

const { NoHouseholdPage } = await import('./NoHouseholdPage');

beforeEach(() => {
  vi.clearAllMocks();
  db.upsert.mockResolvedValue({ error: null });
});
afterEach(cleanup);

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <NoHouseholdPage />
    </QueryClientProvider>,
  );
}

test('a pending account with no profile is asked for a name, and saving creates it', async () => {
  db.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  mount();
  const input = await screen.findByLabelText('Your name');
  fireEvent.change(input, { target: { value: '  Pat  ' } });
  db.maybeSingle.mockResolvedValueOnce({ data: { display_name: 'Pat' }, error: null });
  fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
  await waitFor(() =>
    expect(db.upsert).toHaveBeenCalledWith(
      { user_id: 'u1', display_name: 'Pat' },
      { onConflict: 'user_id' },
    ),
  );
  expect(await screen.findByText(/Signed in as Pat \(pat@example\.com\)/)).toBeTruthy();
  expect(screen.queryByLabelText('Your name')).toBeNull();
});

test('a pending account with a profile shows its name and no form', async () => {
  db.maybeSingle.mockResolvedValue({ data: { display_name: 'Pat' }, error: null });
  mount();
  expect(await screen.findByText(/Signed in as Pat \(pat@example\.com\)/)).toBeTruthy();
  expect(screen.queryByLabelText('Your name')).toBeNull();
});

test('a name that breaks the rule is refused with a message and nothing is written', async () => {
  db.maybeSingle.mockResolvedValue({ data: null, error: null });
  mount();
  const input = await screen.findByLabelText('Your name');
  for (const [value, message] of [
    ['   ', 'Enter a name.'],
    ['x'.repeat(31), 'Keep it to 30 characters or fewer.'],
    ['Pat\tSmith', 'Use one line, with no tabs.'],
  ] as const) {
    fireEvent.change(input, { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText(message)).toBeTruthy();
  }
  expect(db.upsert).not.toHaveBeenCalled();
});
