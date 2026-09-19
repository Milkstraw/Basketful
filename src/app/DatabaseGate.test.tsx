import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DatabaseGate } from './DatabaseGate';
import { noteError, resetDbStatus } from './dbStatus';

const config = vi.hoisted(() => ({ missing: [] as string[] }));
vi.mock('@/lib/env', () => ({
  get supabaseConfig() {
    return { url: 'https://abc.supabase.co', anonKey: 'k', missing: config.missing };
  },
}));

beforeEach(() => {
  config.missing = [];
  resetDbStatus();
});
afterEach(() => resetDbStatus());

function renderGate() {
  return render(
    <DatabaseGate>
      <p>the app</p>
    </DatabaseGate>,
  );
}

test('renders the app when the config is there and nothing has failed', () => {
  renderGate();
  expect(screen.getByText('the app')).toBeTruthy();
});

test('replaces the app once a paused project answers', () => {
  renderGate();
  act(() => noteError({ message: 'Project is paused' }));
  expect(screen.queryByText('the app')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('Database paused');
  // Says where to go: the fix is in the Supabase dashboard, not in the app.
  expect(screen.getByRole('alert').textContent).toContain('Supabase dashboard');
});

test('leaves the app alone for an ordinary failure', () => {
  renderGate();
  act(() => noteError({ status: 500, message: 'Internal Server Error' }));
  expect(screen.getByText('the app')).toBeTruthy();
});

test('names the missing variables instead of rendering a blank page', () => {
  config.missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
  renderGate();
  expect(screen.queryByText('the app')).toBeNull();
  const text = screen.getByRole('alert').textContent ?? '';
  expect(text).toContain('VITE_SUPABASE_URL');
  expect(text).toContain('VITE_SUPABASE_ANON_KEY');
  // They are baked in at build time, so the remedy is a redeploy.
  expect(text).toContain('deploy again');
});
