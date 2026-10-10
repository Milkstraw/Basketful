// #71: Settings > Notifications shows one state per support answer and asks
// for permission only from the button.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { NotificationSupport } from '@/lib/push';

const push = vi.hoisted(() => ({
  key: 'BKEY',
  support: vi.fn<() => NotificationSupport>(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  subscribed: true,
}));
vi.mock('./pushApi', () => ({
  get VAPID_PUBLIC_KEY() {
    return push.key;
  },
  readNotificationSupport: push.support,
  subscribeThisDevice: push.subscribe,
  unsubscribeThisDevice: push.unsubscribe,
  useDeviceSubscribed: () => ({ data: push.subscribed, isPending: false }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({ useSession: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const { NotificationsSection } = await import('./NotificationsSection');

beforeEach(() => {
  vi.clearAllMocks();
  push.key = 'BKEY';
  push.subscribed = true;
  push.subscribe.mockResolvedValue('granted');
  push.unsubscribe.mockResolvedValue(undefined);
});
afterEach(cleanup);

function mount() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NotificationsSection />
    </QueryClientProvider>,
  );
}

test('ask: explains and offers the button, and only the tap subscribes', async () => {
  push.support.mockReturnValue('ask');
  mount();
  expect(push.subscribe).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Turn on notifications' }));
  await waitFor(() => expect(push.subscribe).toHaveBeenCalledWith('u1'));
});

test('needs-install: the Home Screen steps and no button', () => {
  push.support.mockReturnValue('needs-install');
  mount();
  expect(screen.getByText(/Add to Home Screen/)).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

test('denied: the recovery, with the sign-out warning', () => {
  push.support.mockReturnValue('denied');
  mount();
  expect(screen.getByText(/blocked for Basketful/)).toBeTruthy();
  expect(screen.getByText(/signs you out/)).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

test('granted: a switch that turns this device off and on', async () => {
  push.support.mockReturnValue('granted');
  mount();
  const toggle = screen.getByRole('switch', { name: 'Notify me when someone adds to a list' });
  expect(toggle.getAttribute('aria-checked')).toBe('true');
  fireEvent.click(toggle);
  await waitFor(() => expect(push.unsubscribe).toHaveBeenCalled());

  cleanup();
  push.subscribed = false;
  mount();
  fireEvent.click(screen.getByRole('switch'));
  await waitFor(() => expect(push.subscribe).toHaveBeenCalledWith('u1'));
});

test('hidden when the browser cannot, or when no VAPID key is configured', () => {
  push.support.mockReturnValue('unsupported');
  mount();
  expect(screen.queryByText('Notifications')).toBeNull();
  cleanup();
  push.support.mockReturnValue('ask');
  push.key = '';
  mount();
  expect(screen.queryByText('Notifications')).toBeNull();
});
