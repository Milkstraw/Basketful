// #70: Settings > Your name shows the current name and saves a new one.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const db = vi.hoisted(() => ({ maybeSingle: vi.fn(), upsert: vi.fn() }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: db.maybeSingle }) }),
      upsert: db.upsert,
    }),
  },
}));
vi.mock('@/features/auth/AuthProvider', () => ({ useSession: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const { DisplayNameSection } = await import('./DisplayNameSection');

beforeEach(() => {
  vi.clearAllMocks();
  db.maybeSingle.mockResolvedValue({ data: { display_name: 'Will' }, error: null });
});
afterEach(cleanup);

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DisplayNameSection />
    </QueryClientProvider>,
  );
}

const input = () => screen.getByLabelText<HTMLInputElement>('Your name');

test('shows the current name and saves a new one', async () => {
  db.upsert.mockResolvedValue({ error: null });
  mount();
  await waitFor(() => expect(input().value).toBe('Will'));
  fireEvent.change(input(), { target: { value: 'William' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
  await waitFor(() =>
    expect(db.upsert).toHaveBeenCalledWith(
      { user_id: 'u1', display_name: 'William' },
      { onConflict: 'user_id' },
    ),
  );
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Name saved'));
  expect(input().value).toBe('William');
  expect(toast.error).not.toHaveBeenCalled();
});

test('toasts when the save fails', async () => {
  db.upsert.mockResolvedValue({ error: { message: 'Failed to fetch' } });
  mount();
  await waitFor(() => expect(input().value).toBe('Will'));
  fireEvent.change(input(), { target: { value: 'William' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'Could not save your name. Try again.',
      expect.anything(),
    ),
  );
  expect(screen.queryByRole('alert')).toBeNull();
});
