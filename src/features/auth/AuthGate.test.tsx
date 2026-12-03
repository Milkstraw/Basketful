// P6-02: which of the three screens the gate owes you when the session cannot
// be verified. Supabase is mocked; nothing here talks to a network.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { beforeEach, expect, test, vi } from 'vitest';
import { ErrorBoundary } from '@/app/ErrorBoundary';
import { OfflineBanner } from '@/components/OfflineBanner';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signOut: vi.fn(),
  refreshSession: vi.fn(),
}));
const household = vi.hoisted(() => ({ maybeSingle: vi.fn() }));
const profile = vi.hoisted(() => ({ maybeSingle: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth,
    from: (table: string) =>
      table === 'profiles'
        ? { select: () => ({ eq: () => ({ maybeSingle: profile.maybeSingle }) }) }
        : { select: () => ({ limit: () => ({ maybeSingle: household.maybeSingle }) }) },
  },
}));
vi.mock('@/lib/report', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/report')>()),
  reportError: vi.fn(),
}));

const { AuthGate } = await import('./AuthGate');
const { AuthProvider, signOut } = await import('./AuthProvider');

const STORAGE_KEY = 'sb-abcdefghij-auth-token';
const SESSION = {
  access_token: 'a.b.c',
  refresh_token: 'r',
  user: { id: 'u1' },
} as unknown as Session;

let emit: (event: AuthChangeEvent, session: Session | null) => void;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: null });
  auth.signOut.mockImplementation(() => {
    emit('SIGNED_OUT', null);
    return Promise.resolve({ error: null });
  });
  auth.refreshSession.mockResolvedValue({ data: { session: SESSION }, error: null });
  auth.onAuthStateChange.mockImplementation((cb: typeof emit) => {
    emit = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  household.maybeSingle.mockResolvedValue({
    data: { household_id: 'h1', role: 'owner' },
    error: null,
  });
  profile.maybeSingle.mockResolvedValue({ data: { display_name: 'Will' }, error: null });
});

/** Says where the router ended up, so a restore can be asserted on. */
function Screen({ name }: { name: string }) {
  return (
    <>
      <OfflineBanner />
      <p>the app</p>
      <p>
        {name} at {useLocation().pathname}
      </p>
    </>
  );
}

// The shape of App.tsx's table, cut down: one deep route and the catch-all
// that sends everything else to the default.
function mount(initialEntry = '/recipes') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route element={<AuthGate />}>
                <Route path="/recipes" element={<Screen name="recipes" />} />
                <Route path="/plan/:weekStart/shop" element={<Screen name="shop" />} />
                <Route path="*" element={<Navigate to="/recipes" replace />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>,
  );
}

const signIn = () => screen.queryByText(/Welcome to/);
const reconnecting = () => screen.queryByText('Reconnecting');

test('no stored session at all is the sign-in form, not a reconnecting state', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mount();
  await waitFor(() => expect(signIn()).toBeTruthy());
  expect(reconnecting()).toBeNull();
});

test('the INITIAL_SESSION auth-js hands a first visitor is not a lost session', async () => {
  // auth-js emits INITIAL_SESSION to every new subscriber, carrying null when
  // there is nothing to recover. Reading that as "your session went away"
  // would strand a stranger on the reconnecting screen with no way in.
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mount();
  await waitFor(() => expect(signIn()).toBeTruthy());
  act(() => emit('INITIAL_SESSION', null));
  expect(signIn()).toBeTruthy();
  expect(reconnecting()).toBeNull();
});

test('a session that vanishes without a SIGNED_OUT is the reconnecting state', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(SESSION));
  mount();
  await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
  act(() => emit('INITIAL_SESSION', null));
  await waitFor(() => expect(reconnecting()).toBeTruthy());
  expect(signIn()).toBeNull();
});

test('a cold start whose getSession() rejects renders from the stored session', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(SESSION));
  auth.getSession.mockRejectedValue(new Error('storage unreachable'));
  mount();
  await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
  expect(signIn()).toBeNull();
});

test('a session lost with nothing usable to show is the reconnecting state', async () => {
  localStorage.setItem(STORAGE_KEY, '{corrupt');
  auth.getSession.mockResolvedValue({ data: { session: null }, error: { message: 'unreachable' } });
  mount();
  await waitFor(() => expect(reconnecting()).toBeTruthy());
  expect(signIn()).toBeNull();
  expect(screen.getByRole('button', { name: 'Sign in again' })).toBeTruthy();
});

test('a deliberate sign-out is the sign-in form immediately, with no reconnecting state', async () => {
  mount();
  await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
  await act(() => signOut());
  expect(signIn()).toBeTruthy();
  expect(reconnecting()).toBeNull();
});

test('a definitive rejection is the sign-in form, online or not', async () => {
  mount();
  await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
  // auth-js only emits SIGNED_OUT once the token endpoint has answered 400/401
  // against an access token that has already expired.
  act(() => emit('SIGNED_OUT', null));
  expect(signIn()).toBeTruthy();
  expect(reconnecting()).toBeNull();
});

test('offline mid-shop with an expired token keeps the list and the offline banner', async () => {
  // The scenario spec 5 exists for. auth-js treats a network failure as
  // retryable: it keeps the session and emits nothing, so the gate must not
  // invent a sign-out of its own.
  const expired = { ...SESSION, expires_at: Math.floor(Date.now() / 1000) - 3600 } as Session;
  auth.getSession.mockResolvedValue({ data: { session: expired }, error: null });
  auth.refreshSession.mockRejectedValue(new Error('Failed to fetch'));
  const onLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
  try {
    mount();
    await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
    await act(async () => {
      await auth.refreshSession().catch(() => {});
    });
    expect(screen.getByText('the app')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Offline');
    expect(signIn()).toBeNull();
    expect(reconnecting()).toBeNull();
  } finally {
    if (onLine) Object.defineProperty(Navigator.prototype, 'onLine', onLine);
    delete (navigator as { onLine?: boolean }).onLine;
  }
});

test('a 401 from the household query reconnects rather than reaching the boundary', async () => {
  household.maybeSingle.mockResolvedValue({
    data: null,
    error: { status: 401, message: 'JWT expired' },
  });
  mount();
  await waitFor(() => expect(reconnecting()).toBeTruthy());
  expect(screen.queryByText(/Something/)).toBeNull();
  expect(signIn()).toBeNull();
  // It heals itself rather than waiting for a tap nobody may give it.
  expect(auth.refreshSession).toHaveBeenCalledTimes(1);
});

test('a dropped radio on the household query reconnects rather than reaching the boundary', async () => {
  household.maybeSingle.mockResolvedValue({
    data: null,
    error: { status: 0, message: 'TypeError: Failed to fetch' },
  });
  mount();
  await waitFor(() => expect(reconnecting()).toBeTruthy());
  expect(screen.queryByText(/Something/)).toBeNull();
});

test('a real fault on the household query still reaches the boundary', async () => {
  household.maybeSingle.mockResolvedValue({
    data: null,
    error: { status: 500, message: 'internal error' },
  });
  mount();
  await waitFor(() => expect(screen.getByText(/Something/)).toBeTruthy());
  expect(reconnecting()).toBeNull();
});

test('a paused project keeps its own screen, with no reconnecting state under it', async () => {
  household.maybeSingle.mockResolvedValue({ data: null, error: { message: 'Project is paused' } });
  mount();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Database paused'));
  expect(reconnecting()).toBeNull();
  expect(signIn()).toBeNull();
});

// --- P6-05: return to the attempted route ------------------------------------

const ATTEMPTED = 'basketful.attempted-route';
const DEEP = '/plan/2026-09-20/shop';

test('a signed-out visit to a deep link lands there after signing in', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mount(DEEP);
  await waitFor(() => expect(signIn()).toBeTruthy());
  expect(sessionStorage.getItem(ATTEMPTED)).toBe(DEEP);

  act(() => emit('SIGNED_IN', SESSION));
  await waitFor(() => expect(screen.getByText(`shop at ${DEEP}`)).toBeTruthy());
});

test('the deep link survives a round trip that lands back on the origin', async () => {
  // What Google OAuth does: redirectTo is window.location.origin, so the path
  // is gone from the URL by the time the session arrives.
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mount(DEEP);
  await waitFor(() => expect(signIn()).toBeTruthy());
  // Splits the two halves: if this holds and the assertion below does not, the
  // route was remembered and lost on the way back, which is a different bug
  // from never having remembered it. Spec: docs/specs/FIX-flaky-authgate-round-trip.md.
  expect(sessionStorage.getItem(ATTEMPTED)).toBe(DEEP);
  cleanup();

  // Back from the provider, signed in, on the origin with the path gone.
  auth.getSession.mockResolvedValue({ data: { session: SESSION }, error: null });
  mount('/');
  // The only test here that mounts twice, so the only one that can exceed the
  // 1000 ms default when the machine is loaded. A longer wait cannot mask a
  // real failure: if the route were wiped, the text never appears at all.
  await waitFor(() => expect(screen.getByText(`shop at ${DEEP}`)).toBeTruthy(), {
    timeout: 5000,
  });
});

test('a sign-out mid-shop and a sign-in after it restore the shopping screen', async () => {
  mount(DEEP);
  await waitFor(() => expect(screen.getByText(`shop at ${DEEP}`)).toBeTruthy());
  await act(() => signOut());
  expect(signIn()).toBeTruthy();

  act(() => emit('SIGNED_IN', SESSION));
  await waitFor(() => expect(screen.getByText(`shop at ${DEEP}`)).toBeTruthy());
});

test('a sign-in from the root lands on the default screen, as today', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  mount('/');
  await waitFor(() => expect(signIn()).toBeTruthy());
  expect(sessionStorage.getItem(ATTEMPTED)).toBeNull();

  act(() => emit('SIGNED_IN', SESSION));
  await waitFor(() => expect(screen.getByText('recipes at /recipes')).toBeTruthy());
});

test('a captured route that is not an in-app path falls back to the default', async () => {
  sessionStorage.setItem(ATTEMPTED, 'https://evil.example/steal');
  mount('/');
  await waitFor(() => expect(screen.getByText('recipes at /recipes')).toBeTruthy());
});

test('a captured route that is not a known route reaches the default in one hop', async () => {
  sessionStorage.setItem(ATTEMPTED, '/gone');
  mount('/');
  await waitFor(() => expect(screen.getByText('recipes at /recipes')).toBeTruthy());
  expect(sessionStorage.getItem(ATTEMPTED)).toBeNull();
});

test('the reconnecting state does not consume the route it may still need', async () => {
  sessionStorage.setItem(ATTEMPTED, DEEP);
  localStorage.setItem(STORAGE_KEY, '{corrupt');
  auth.getSession.mockResolvedValue({ data: { session: null }, error: { message: 'unreachable' } });
  mount('/');
  await waitFor(() => expect(reconnecting()).toBeTruthy());
  expect(sessionStorage.getItem(ATTEMPTED)).toBe(DEEP);
});

// #70: a member with no name is asked once, before any screen.
const nameStep = () => screen.queryByRole('heading', { name: 'What should we call you?' });

test('a member with no profile gets the name step instead of the app', async () => {
  profile.maybeSingle.mockResolvedValue({ data: null, error: null });
  mount();
  await waitFor(() => expect(nameStep()).toBeTruthy());
  expect(screen.queryByText('the app')).toBeNull();
  expect(screen.getByLabelText('Your name')).toBeTruthy();
});

test('a member with a profile gets the app', async () => {
  mount();
  await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
  expect(nameStep()).toBeNull();
});

test('a profile read that fails lets the member through', async () => {
  profile.maybeSingle.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
  mount();
  await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
  expect(nameStep()).toBeNull();
});

test('after a failed profile read lets a member in, a refetch on focus does not swap in the step', async () => {
  profile.maybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } });
  profile.maybeSingle.mockResolvedValue({ data: null, error: null });
  mount();
  await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await waitFor(() => expect(profile.maybeSingle).toHaveBeenCalledTimes(2));
  expect(screen.getByText('the app')).toBeTruthy();
  expect(nameStep()).toBeNull();
  focusManager.setFocused(undefined);
});

// #143: the loading screen from index.html covers the gap the gate leaves
// while it works out what to show, and comes down at any destination.
test('the gate holds the loading screen while it loads and lets go at the app', async () => {
  const { resetSplash, splashReady } = await import('@/app/splash');
  resetSplash();
  const splash = document.createElement('div');
  splash.id = 'splash';
  document.body.append(splash);
  try {
    let answer!: (value: unknown) => void;
    household.maybeSingle.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mount();
    // The app has rendered once, as App.tsx reports; the household is still loading.
    splashReady();
    await act(async () => {});
    expect(screen.queryByText('the app')).toBeNull();
    expect(signIn()).toBeNull();
    expect(splash.hasAttribute('data-leaving')).toBe(false);

    await act(async () => answer({ data: { household_id: 'h1', role: 'owner' }, error: null }));
    await waitFor(() => expect(screen.getByText('the app')).toBeTruthy());
    await waitFor(() => expect(splash.hasAttribute('data-leaving')).toBe(true));
  } finally {
    splash.remove();
  }
});

test('the gate lets go of the loading screen at the sign-in form too', async () => {
  const { resetSplash, splashReady } = await import('@/app/splash');
  resetSplash();
  const splash = document.createElement('div');
  splash.id = 'splash';
  document.body.append(splash);
  try {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mount();
    splashReady();
    await waitFor(() => expect(signIn()).toBeTruthy());
    await waitFor(() => expect(splash.hasAttribute('data-leaving')).toBe(true));
  } finally {
    splash.remove();
  }
});
