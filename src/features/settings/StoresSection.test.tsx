// #97: renaming is this dialog's only job, so it opens with its field focused.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { RenameDialog } from './StoresSection';

afterEach(cleanup);

test('Rename store opens with the name field focused, ready to type', () => {
  render(
    <RenameDialog
      store={{ id: 's1', name: 'Winco', position: 0, is_default: true, aisle_order: [] }}
      onClose={vi.fn()}
      onSave={vi.fn()}
      saving={false}
    />,
  );
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Store name' }));
});
