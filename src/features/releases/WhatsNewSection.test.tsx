import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { WhatsNewSection } from './WhatsNewSection';

vi.mock('./version', () => ({ APP_VERSION: '1.1.0' }));
vi.mock('./notes', () => ({
  RELEASE_NOTES: [
    { version: 'next', date: '', new: ['Not released yet.'], fixed: [] },
    { version: '1.1.0', date: '2026-10-15', new: [], fixed: ['A fix.'] },
    { version: '1.0.0', date: '2026-09-25', new: ['The first.'], fixed: [] },
  ],
}));

test('shows the running version', () => {
  render(<WhatsNewSection />);
  expect(screen.getByText('Version 1.1.0')).toBeTruthy();
});

test('opens every released version, with only the headings each one has', () => {
  render(<WhatsNewSection />);
  fireEvent.click(screen.getByRole('button', { name: 'See what’s new' }));
  const regions = screen.getAllByRole('region');
  expect(regions.map((r) => r.getAttribute('aria-label'))).toEqual([
    'Version 1.1.0',
    'Version 1.0.0',
  ]);
  expect(regions[0]!.textContent).toContain('Fixed');
  expect(regions[0]!.textContent).not.toContain('New');
  expect(screen.queryByText('Not released yet.')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
  expect(screen.queryAllByRole('region')).toEqual([]);
});
