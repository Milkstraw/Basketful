import { fireEvent, render as rtlRender, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { expect, test, vi } from 'vitest';
import { App } from './App';
import { AppShell } from './app/AppShell';
import { activeWeekStart } from './features/plans/weeks';

// The shell holds the What's new card, which reads through TanStack Query.
const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

test('signed out, the app shows only the Google sign-in', async () => {
  // `/` is the public home page (spec 15); the gate is on every app route.
  window.history.pushState({}, '', '/recipes');
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
});

test('the shell renders the four tabs with the current one marked', () => {
  render(
    <MemoryRouter initialEntries={['/shop']}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/shop" element={<h1>Your list</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your list');
  const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
  expect(links.map((l) => l.getAttribute('href'))).toEqual([
    '/recipes',
    '/plan',
    '/shop',
    '/settings',
  ]);
  expect(links[2]?.getAttribute('aria-current')).toBe('page');
});

test.each([
  ['/plan/2026-09-13/shop', '/shop'],
  ['/plan/2026-09-13/shop/item/i1', '/shop'],
  ['/plan/2026-09-13', '/plan'],
  ['/recipes/r1/edit', '/recipes'],
])('on %s the %s tab is current', (path, tab) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="*" element={<h1>Screen</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  const current = within(screen.getByRole('navigation', { name: 'Main' }))
    .getAllByRole('link')
    .filter((l) => l.getAttribute('aria-current') === 'page');
  expect(current.map((l) => l.getAttribute('href'))).toEqual([tab]);
});

// #88: with the week start cached, Plan and Shop link straight to this week
// rather than to the /plan and /shop redirects. A re-tap on the live tab is
// then a same-path tap that commits in place, where a push to /plan started an
// exit before the redirect could bring the screen straight back.
test('with the week start cached, Plan and Shop link straight to this week', () => {
  const client = new QueryClient();
  client.setQueryData(['household', undefined], { household_id: 'h1', role: 'owner' });
  client.setQueryData(['plan-defaults', 'h1'], {
    defaultServings: 4,
    weekStartDow: 1,
    unitSystem: 'us',
  });
  const week = activeWeekStart(new Date(), 1);
  rtlRender(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/plan/${week}`]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="*" element={<h1>Screen</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
  expect(links.map((l) => l.getAttribute('href'))).toEqual([
    '/recipes',
    `/plan/${week}`,
    `/plan/${week}/shop`,
    '/settings',
  ]);
  // The live tab links to the path already on screen.
  expect(links[1]?.getAttribute('aria-current')).toBe('page');
});

// The week is worked out when the pill renders. An app left open over a week
// boundary has not re-rendered it, so the tap checks again, as /plan did.
test('a tap after the week has rolled over goes to the new week', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 8, 27, 23, 59)); // Sunday night
    const client = new QueryClient();
    client.setQueryData(['household', undefined], { household_id: 'h1', role: 'owner' });
    client.setQueryData(['plan-defaults', 'h1'], {
      defaultServings: 4,
      weekStartDow: 1,
      unitSystem: 'us',
    });
    function Where() {
      return <h1>{useLocation().pathname}</h1>;
    }
    rtlRender(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/plan/2026-09-21']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="*" element={<Where />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const plan = within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', {
      name: 'Plan',
    });
    expect(plan.getAttribute('href')).toBe('/plan/2026-09-21');

    vi.setSystemTime(new Date(2026, 8, 28, 8, 0)); // Monday morning, nothing re-rendered
    fireEvent.click(plan);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('/plan/2026-09-28');
  } finally {
    vi.useRealTimers();
  }
});
