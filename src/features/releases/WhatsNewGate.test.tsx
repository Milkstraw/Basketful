import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Release } from '@/lib/releases';
import { WhatsNewGate } from './WhatsNewGate';

const state = vi.hoisted(() => ({
  release: (version: string, date: string, extra: Partial<Release> = {}): Release => ({
    version,
    date,
    new: [`Something new in ${version}.`],
    fixed: [],
    ...extra,
  }),
  lastSeen: { isSuccess: true, data: null as string | null },
  createdAt: '2026-01-01T00:00:00Z',
  record: vi.fn(),
}));

vi.mock('./version', () => ({ APP_VERSION: '1.2.0' }));
vi.mock('./notes', () => ({
  RELEASE_NOTES: [
    state.release('next', '', { new: ['Not released yet.'] }),
    state.release('1.2.0', '2026-11-01', { fixed: ['A fix in 1.2.0.'] }),
    state.release('1.1.0', '2026-10-15'),
    state.release('1.0.0', '2026-09-25'),
  ],
}));
vi.mock('./api', () => ({
  useLastSeenVersion: () => state.lastSeen,
  useRecordSeenVersion: () => ({ mutate: state.record }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useSession: () => ({ user: { id: 'u1', created_at: state.createdAt } }),
}));

beforeEach(() => {
  state.lastSeen = { isSuccess: true, data: null };
  state.createdAt = '2026-01-01T00:00:00Z';
});
afterEach(() => vi.clearAllMocks());

const shown = () =>
  screen.queryAllByRole('region').map((region) => region.getAttribute('aria-label'));

test('shows every release since the one last seen, newest first', () => {
  state.lastSeen.data = '1.0.0';
  render(<WhatsNewGate />);
  expect(screen.getByText('What’s new')).toBeTruthy();
  expect(shown()).toEqual(['Version 1.2.0', 'Version 1.1.0']);
  expect(screen.getByText('A fix in 1.2.0.')).toBeTruthy();
  expect(screen.queryByText('Not released yet.')).toBeNull();
  expect(state.record).not.toHaveBeenCalled();
});

test('Got it records the running version and closes the card', () => {
  state.lastSeen.data = '1.0.0';
  render(<WhatsNewGate />);
  fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
  expect(state.record).toHaveBeenCalledExactlyOnceWith('1.2.0');
  expect(screen.queryByText('What’s new')).toBeNull();
});

test('closing the sheet any other way records it too', () => {
  state.lastSeen.data = '1.1.0';
  render(<WhatsNewGate />);
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(state.record).toHaveBeenCalledExactlyOnceWith('1.2.0');
});

// A failed write is reported by the mutation cache; the card still closes and
// comes back next launch, since nothing was stored.
test('a failed write still closes the card', () => {
  state.lastSeen.data = '1.1.0';
  state.record.mockImplementation(() => {
    /* the real mutation reports and settles; nothing reaches the component */
  });
  render(<WhatsNewGate />);
  fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
  expect(screen.queryByText('What’s new')).toBeNull();
});

test('never recorded: the releases since the account was created', () => {
  state.createdAt = '2026-10-01T09:00:00Z';
  render(<WhatsNewGate />);
  expect(shown()).toEqual(['Version 1.2.0', 'Version 1.1.0']);
});

test('a new account sees nothing and is recorded at the running version', () => {
  state.createdAt = '2026-11-20T09:00:00Z';
  render(<WhatsNewGate />);
  expect(screen.queryByText('What’s new')).toBeNull();
  expect(state.record).toHaveBeenCalledExactlyOnceWith('1.2.0');
});

test('a stale build shows nothing and never lowers what a newer one stored', () => {
  state.lastSeen.data = '1.3.0';
  render(<WhatsNewGate />);
  expect(screen.queryByText('What’s new')).toBeNull();
  expect(state.record).not.toHaveBeenCalled();
});

test('nothing while the stored version is loading', () => {
  state.lastSeen = { isSuccess: false, data: null };
  render(<WhatsNewGate />);
  expect(screen.queryByText('What’s new')).toBeNull();
  expect(state.record).not.toHaveBeenCalled();
});

test('nothing to record once the running version is seen', () => {
  state.lastSeen.data = '1.2.0';
  render(<WhatsNewGate />);
  expect(screen.queryByText('What’s new')).toBeNull();
  expect(state.record).not.toHaveBeenCalled();
});
