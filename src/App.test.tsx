import { render as rtlRender, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';
import { App } from './App';
import { AppShell } from './app/AppShell';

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
