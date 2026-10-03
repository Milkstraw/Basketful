import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { UpdateBanner } from './UpdateBanner';

const state = vi.hoisted(() => ({ available: false }));
vi.mock('./useUpdateAvailable', () => ({ useUpdateAvailable: () => state.available }));

afterEach(() => {
  state.available = false;
});

test('nothing while the running build is the newest', () => {
  render(<UpdateBanner reload={vi.fn()} />);
  expect(screen.queryByRole('status')).toBeNull();
});

test('a waiting build offers a reload, and only the tap reloads', () => {
  state.available = true;
  const reload = vi.fn();
  render(<UpdateBanner reload={reload} />);
  expect(screen.getByRole('status').textContent).toContain('A new version of Basketful is ready.');
  expect(reload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
  expect(reload).toHaveBeenCalledOnce();
});
