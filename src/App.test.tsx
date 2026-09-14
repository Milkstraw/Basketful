import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';
import { App } from './App';
import { AppShell } from './app/AppShell';
import { RecipesPage } from './app/pages';

test('signed out, the app shows only the Google sign-in', async () => {
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
});

test('the shell renders the four tabs with the current one marked', () => {
  render(
    <MemoryRouter initialEntries={['/recipes']}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/recipes" element={<RecipesPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your recipes');
  const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
  expect(links.map((l) => l.getAttribute('href'))).toEqual([
    '/recipes',
    '/plan',
    '/shop',
    '/settings',
  ]);
  expect(links[0]?.getAttribute('aria-current')).toBe('page');
});
