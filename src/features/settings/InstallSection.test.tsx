import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { InstallSection } from './InstallSection';

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: false, media: query }) as MediaQueryList,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('renders nothing once already installed (standalone display mode)', () => {
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: true, media: query }) as MediaQueryList,
  );
  const { container } = render(<InstallSection />);
  expect(container.firstChild).toBeNull();
});

test('shows manual add-to-home-screen copy with no install button when the browser never fires beforeinstallprompt', () => {
  render(<InstallSection />);
  expect(screen.getByText('Install Basketful')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  expect(screen.getByText(/Add to Home Screen/)).toBeTruthy();
});

test('shows an Install button once beforeinstallprompt fires, and calls prompt() on click', async () => {
  render(<InstallSection />);
  const prompt = vi.fn().mockResolvedValue(undefined);
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome: 'accepted' as const }),
  });
  fireEvent(window, event);

  const button = await screen.findByRole('button', { name: 'Install' });
  fireEvent.click(button);
  expect(prompt).toHaveBeenCalled();
});

test('hides itself once appinstalled fires', () => {
  const { container } = render(<InstallSection />);
  fireEvent(window, new Event('appinstalled'));
  expect(container.firstChild).toBeNull();
});
