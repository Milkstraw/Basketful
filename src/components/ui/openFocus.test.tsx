// #97: sheets and dialogs open with focus on themselves, not their first field,
// unless a field asks for it with autoFocus.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Dialog, DialogContent, DialogTitle } from './dialog';
import { Input } from './input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from './sheet';

afterEach(cleanup);

function ItemSheet({ autoFocus = false, onClose = () => {} }) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetTitle>Yellow onion</SheetTitle>
        <SheetDescription>Quantity, category, and store</SheetDescription>
        <Input aria-label="Quantity" autoFocus={autoFocus} />
        <button type="button">Pantry</button>
      </SheetContent>
    </Sheet>
  );
}

test('a sheet opens focused on itself, with no field focused', () => {
  render(<ItemSheet />);
  const sheet = screen.getByRole('dialog', { name: 'Yellow onion' });
  expect(document.activeElement).toBe(sheet);
  expect(document.activeElement).not.toBe(screen.getByRole('textbox', { name: 'Quantity' }));
});

test('its fields stay reachable: tabbable, and focused when tapped', () => {
  render(<ItemSheet />);
  const quantity = screen.getByRole('textbox', { name: 'Quantity' });
  expect(quantity.tabIndex).toBe(0);
  quantity.focus();
  expect(document.activeElement).toBe(quantity);
});

test('a field with autoFocus opts back in', () => {
  render(<ItemSheet autoFocus />);
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Quantity' }));
});

test('a dialog opens the same way, and autoFocus opts in there too', () => {
  const { unmount } = render(
    <Dialog open>
      <DialogContent>
        <DialogTitle>Rename store</DialogTitle>
        <Input aria-label="Store name" />
      </DialogContent>
    </Dialog>,
  );
  expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Rename store' }));
  unmount();

  render(
    <Dialog open>
      <DialogContent>
        <DialogTitle>Rename store</DialogTitle>
        <Input aria-label="Store name" autoFocus />
      </DialogContent>
    </Dialog>,
  );
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Store name' }));
});

test("a caller's own onOpenAutoFocus still runs, and wins if it prevents the default", () => {
  const own = vi.fn((event: Event) => event.preventDefault());
  render(
    <Sheet open>
      <SheetContent onOpenAutoFocus={own}>
        <SheetTitle>Filters</SheetTitle>
        <Input aria-label="Ingredient" />
      </SheetContent>
    </Sheet>,
  );
  expect(own).toHaveBeenCalledTimes(1);
  expect(document.activeElement).not.toBe(screen.getByRole('dialog', { name: 'Filters' }));
});

test('Escape and the close button still close it', () => {
  const onClose = vi.fn();
  const { unmount } = render(<ItemSheet onClose={onClose} />);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
  unmount();

  render(<ItemSheet onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(2);
});
