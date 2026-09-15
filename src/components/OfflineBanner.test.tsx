import { cleanup, render, screen } from '@testing-library/react';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { OfflineBanner } from './OfflineBanner';

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test('renders nothing while online', () => {
  const { container } = render(<OfflineBanner />);
  expect(container.firstChild).toBeNull();
});

test('shows the offline banner text once the browser goes offline', () => {
  render(<OfflineBanner />);
  act(() => window.dispatchEvent(new Event('offline')));
  expect(screen.getByRole('status').textContent).toContain('Offline');
});
