// P6-01/02/03: the provider is where "signed out" is told apart from "the
// refresh did not land". Supabase and the reporter are both mocked; nothing
// here talks to a network.
import { act, render, screen, waitFor } from '@testing-library/react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { beforeEach, expect, test, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signOut: vi.fn(),
  refreshSession: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { auth } }));

const report = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock('@/lib/report', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/report')>()),
  reportError: report.reportError,
}));

const { AuthProvider, signOut, useSession } = await import('./AuthProvider');

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.payload.signature';
const STORAGE_KEY = 'sb-abcdefghij-auth-token';
const SESSION = {
  access_token: TOKEN,
  refresh_token: 'refresh-me',
  user: { id: 'u1' },
} as unknown as Session;

let emit: (event: AuthChangeEvent, session: Session | null) => void;

function Probe() {
  const session = useSession();
  if (session === undefined) return <p>loading</p>;
  return <p>{session ? `user ${session.user.id}` : 'signed out'}</p>;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  auth.refreshSession.mockResolvedValue({ data: { session: SESSION }, error: null });
  auth.onAuthStateChange.mockImplementation((cb: typeof emit) => {
    emit = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
});

async function mount() {
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await waitFor(() => expect(auth.onAuthStateChange).toHaveBeenCalled());
}

test('a SIGNED_OUT that followed our own signOut() reports nothing', async () => {
  await mount();
  auth.signOut.mockImplementation(() => {
    emit('SIGNED_OUT', null);
    return Promise.resolve({ error: null });
  });
  await act(() => signOut());
  expect(report.reportError).not.toHaveBeenCalled();
  expect(screen.getByText('signed out')).toBeTruthy();
});

test('an unasked-for SIGNED_OUT reports once, with online and hadStoredToken', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(SESSION));
  await mount();
  act(() => emit('SIGNED_OUT', null));

  expect(report.reportError).toHaveBeenCalledTimes(1);
  const [error, context] = report.reportError.mock.calls[0] as [Error, Record<string, unknown>];
  expect(error.message).toBe('unexpected sign-out');
  expect(context).toMatchObject({
    scope: 'auth.signedOut',
    online: navigator.onLine,
    hadStoredToken: true,
  });
  // The boolean, never the token behind it.
  expect(JSON.stringify(context)).not.toContain(TOKEN);
  expect(JSON.stringify(context)).not.toContain('refresh-me');
});

test('an unasked-for SIGNED_OUT with nothing left in storage says so', async () => {
  await mount();
  act(() => emit('SIGNED_OUT', null));
  const [, context] = report.reportError.mock.calls[0] as [Error, Record<string, unknown>];
  expect(context).toMatchObject({ hadStoredToken: false });
});

test('TOKEN_REFRESHED, INITIAL_SESSION and SIGNED_IN report nothing', async () => {
  await mount();
  act(() => {
    emit('INITIAL_SESSION', SESSION);
    emit('SIGNED_IN', SESSION);
    emit('TOKEN_REFRESHED', SESSION);
  });
  expect(report.reportError).not.toHaveBeenCalled();
  expect(screen.getByText('user u1')).toBeTruthy();
});

test('a deliberate sign-out does not swallow the next unexpected one', async () => {
  await mount();
  auth.signOut.mockImplementation(() => {
    emit('SIGNED_OUT', null);
    return Promise.resolve({ error: null });
  });
  await act(() => signOut());
  act(() => emit('SIGNED_OUT', null));
  expect(report.reportError).toHaveBeenCalledTimes(1);
});

test('a signOut() that throws does not swallow the next unexpected sign-out', async () => {
  await mount();
  auth.signOut.mockRejectedValue(new Error('storage is gone'));
  await act(async () => {
    await expect(signOut()).rejects.toThrow('storage is gone');
  });
  act(() => emit('SIGNED_OUT', null));
  expect(report.reportError).toHaveBeenCalledTimes(1);
  const [error] = report.reportError.mock.calls[0] as [Error];
  expect(error.message).toBe('unexpected sign-out');
});

function show(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

test('becoming visible refreshes once, and a second event mid-flight does not', async () => {
  let release!: (value: { data: { session: Session | null }; error: null }) => void;
  auth.refreshSession.mockReturnValue(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  await mount();

  act(() => show('visible'));
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);

  // iOS fires visibilitychange freely; the second must not race the first into
  // consuming its rotated refresh token.
  act(() => show('visible'));
  act(() => show('visible'));
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);

  await act(async () => {
    release({ data: { session: SESSION }, error: null });
    await Promise.resolve();
  });
  act(() => show('visible'));
  expect(auth.refreshSession).toHaveBeenCalledTimes(2);
});

test('going away does not refresh', async () => {
  await mount();
  act(() => show('hidden'));
  expect(auth.refreshSession).not.toHaveBeenCalled();
});

test('a resume refresh that fails offline is quiet: no report, no sign-out', async () => {
  auth.refreshSession.mockRejectedValue(new Error('Failed to fetch'));
  await mount();
  await waitFor(() => expect(screen.getByText('user u1')).toBeTruthy());
  await act(async () => {
    show('visible');
    await Promise.resolve();
  });
  expect(report.reportError).not.toHaveBeenCalled();
  expect(screen.getByText('user u1')).toBeTruthy();
});

test('the listener comes off on unmount', async () => {
  const { unmount } = render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  await waitFor(() => expect(auth.onAuthStateChange).toHaveBeenCalled());
  unmount();
  act(() => show('visible'));
  expect(auth.refreshSession).not.toHaveBeenCalled();
});
