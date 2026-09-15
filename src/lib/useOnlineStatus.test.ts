import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useOnlineStatus } from './useOnlineStatus';

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

test('starts from navigator.onLine', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const { result } = renderHook(() => useOnlineStatus());
  expect(result.current).toBe(false);
});

test('flips to false on the offline event and back on online', () => {
  const { result } = renderHook(() => useOnlineStatus());
  expect(result.current).toBe(true);

  act(() => window.dispatchEvent(new Event('offline')));
  expect(result.current).toBe(false);

  act(() => window.dispatchEvent(new Event('online')));
  expect(result.current).toBe(true);
});
