import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { AdminSection } from './AdminSection';

const state = vi.hoisted(() => ({ isAdmin: undefined as boolean | undefined }));

vi.mock('./adminApi', () => ({
  usePlatformAdmin: () => ({ data: state.isAdmin }),
}));

const show = () =>
  render(
    <MemoryRouter>
      <AdminSection />
    </MemoryRouter>,
  );

test('an admin gets a row that leads to /admin', () => {
  state.isAdmin = true;
  show();
  expect(screen.getByRole('link', { name: /admin portal/i }).getAttribute('href')).toBe('/admin');
});

// The entrance is a convenience, not a boundary - but it should not appear.
test('a non-admin gets nothing at all', () => {
  state.isAdmin = false;
  const { container } = show();
  expect(container.textContent).toBe('');
});

// Settings must not flash a row that then disappears.
test('nothing renders while the check is still resolving', () => {
  state.isAdmin = undefined;
  const { container } = show();
  expect(container.textContent).toBe('');
});
