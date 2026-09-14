import { render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from './App';

test('root redirects to the recipes tab inside the shell', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your recipes');
  const nav = screen.getByRole('navigation', { name: 'Main' });
  const links = within(nav).getAllByRole('link');
  expect(links.map((l) => l.getAttribute('href'))).toEqual([
    '/recipes',
    '/plan',
    '/shop',
    '/settings',
  ]);
  expect(links[0]?.getAttribute('aria-current')).toBe('page');
});
