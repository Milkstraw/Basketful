// #71: the library's one-time offer.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { NotificationSupport } from '@/lib/push';

const push = vi.hoisted(() => ({
  support: vi.fn<() => NotificationSupport>(),
  subscribe: vi.fn(),
}));
vi.mock('./pushApi', () => ({
  VAPID_PUBLIC_KEY: 'BKEY',
  readNotificationSupport: push.support,
  subscribeThisDevice: push.subscribe,
  unsubscribeThisDevice: vi.fn(),
  useDeviceSubscribed: vi.fn(),
}));
vi.mock('@/features/auth/AuthProvider', () => ({ useSession: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const { NotificationsCard, DISMISSED_KEY } = await import('./NotificationsCard');

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
afterEach(cleanup);

const card = () => screen.queryByRole('heading', { name: 'Know when the list changes' });

test('undecided: offers Turn on, and only the tap subscribes', async () => {
  push.support.mockReturnValue('ask');
  render(<NotificationsCard />);
  expect(card()).toBeTruthy();
  expect(push.subscribe).not.toHaveBeenCalled();

  push.subscribe.mockResolvedValue('granted');
  push.support.mockReturnValue('granted');
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
  await waitFor(() => expect(card()).toBeNull());
  expect(push.subscribe).toHaveBeenCalledWith('u1');
});

test('an iOS Safari tab gets the Home Screen steps instead of Turn on', () => {
  push.support.mockReturnValue('needs-install');
  render(<NotificationsCard />);
  expect(screen.getByText(/Add to Home Screen/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull();
});

test('dismissed on this device: never shows again', () => {
  push.support.mockReturnValue('ask');
  render(<NotificationsCard />);
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(card()).toBeNull();
  expect(localStorage.getItem(DISMISSED_KEY)).toBe('1');

  cleanup();
  render(<NotificationsCard />);
  expect(card()).toBeNull();
});

test('granted or denied: no card', () => {
  for (const state of ['granted', 'denied', 'unsupported'] as const) {
    push.support.mockReturnValue(state);
    render(<NotificationsCard />);
    expect(card()).toBeNull();
    cleanup();
  }
});
