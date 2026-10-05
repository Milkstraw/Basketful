import { afterEach, describe, expect, test, vi } from 'vitest';
import { registerServiceWorker } from './registerServiceWorker';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('registerServiceWorker', () => {
  test('does nothing in dev, even when serviceWorker is supported', () => {
    const register = vi.fn();
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    registerServiceWorker(true);
    expect(register).not.toHaveBeenCalled();
  });

  test('does nothing when the browser has no serviceWorker support', () => {
    vi.stubGlobal('navigator', {});
    // Should not throw despite no serviceWorker on navigator.
    expect(() => registerServiceWorker(false)).not.toThrow();
  });

  test('registers /sw.js outside dev when supported, after load', () => {
    const register = vi.fn().mockResolvedValue(undefined);
    const listeners: Record<string, () => void> = {};
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    vi.stubGlobal('window', {
      addEventListener: (event: string, cb: () => void) => {
        listeners[event] = cb;
      },
    });

    registerServiceWorker(false);
    expect(register).not.toHaveBeenCalled();

    listeners.load?.();
    expect(register).toHaveBeenCalledWith('/sw.js');
  });
});
