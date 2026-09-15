import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

function stubWakeLock() {
  const release = vi.fn().mockResolvedValue(undefined);
  const request = vi.fn().mockResolvedValue({ release });
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request },
  });
  return { request, release };
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'wakeLock');
});

test('requests a screen wake lock on mount and releases it on unmount', async () => {
  const { request, release } = stubWakeLock();
  const { unmount } = renderHook(() => useWakeLock());
  await act(async () => {});
  expect(request).toHaveBeenCalledWith('screen');
  expect(release).not.toHaveBeenCalled();

  unmount();
  await act(async () => {});
  expect(release).toHaveBeenCalled();
});

test('re-acquires the lock when the tab becomes visible again', async () => {
  const { request } = stubWakeLock();
  renderHook(() => useWakeLock());
  await act(async () => {});
  expect(request).toHaveBeenCalledTimes(1);

  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  await act(async () => {});
  expect(request).toHaveBeenCalledTimes(1);

  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
  await act(async () => {});
  expect(request).toHaveBeenCalledTimes(2);
});

test('degrades silently when the Wake Lock API is unsupported', async () => {
  Reflect.deleteProperty(navigator, 'wakeLock');
  expect(() => renderHook(() => useWakeLock())).not.toThrow();
  await act(async () => {});
});

test('does not acquire a lock when disabled', async () => {
  const { request } = stubWakeLock();
  renderHook(() => useWakeLock(false));
  await act(async () => {});
  expect(request).not.toHaveBeenCalled();
});

test('a rejected request does not throw', async () => {
  const request = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  expect(() => renderHook(() => useWakeLock())).not.toThrow();
  await act(async () => {});
  expect(request).toHaveBeenCalled();
});
