import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SchemaBanner } from './SchemaBanner';
import { resetSchemaBanner } from './schemaDismissed';
import type { SchemaStatus } from './useSchemaStatus';

const state = vi.hoisted(() => ({ status: 'behind' as SchemaStatus }));
vi.mock('./useSchemaStatus', () => ({ useSchemaStatus: () => state.status }));

beforeEach(() => {
  state.status = 'behind';
  resetSchemaBanner();
});
afterEach(cleanup);

test('says the database needs an update', () => {
  render(<SchemaBanner />);
  expect(screen.getByRole('status').textContent).toContain(
    'The database needs an update. Some features may not work until it’s applied.',
  );
});

test.each(['checking', 'ok', 'unknown'] as const)('shows nothing while %s', (status) => {
  state.status = status;
  const { container } = render(<SchemaBanner />);
  expect(container.firstChild).toBeNull();
});

test('Dismiss hides it, and it stays hidden when the shell mounts again', () => {
  const { unmount } = render(<SchemaBanner />);
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(screen.queryByRole('status')).toBeNull();
  unmount();
  render(<SchemaBanner />);
  expect(screen.queryByRole('status')).toBeNull();
});

test('the Dismiss tap target is 48 px', () => {
  render(<SchemaBanner />);
  expect(screen.getByRole('button', { name: 'Dismiss' }).className).toContain('size-12');
});
