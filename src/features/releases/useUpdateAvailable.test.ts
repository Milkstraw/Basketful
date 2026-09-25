import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { UPDATE_POLL_MS, useUpdateAvailable } from './useUpdateAvailable';

const setVisibility = (value: 'visible' | 'hidden') =>
  Object.defineProperty(document, 'visibilityState', { configurable: true, value });

const resume = async () => {
  setVisibility('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  await act(async () => {});
};

afterEach(() => {
  setVisibility('visible');
  vi.restoreAllMocks();
});

test('never checks on mount: a fresh launch is already the newest build', async () => {
  const fetchFile = vi.fn(async () => ({ build: 'new' }));
  const { result } = renderHook(() => useUpdateAvailable('old', fetchFile));
  await act(async () => {});
  expect(fetchFile).not.toHaveBeenCalled();
  expect(result.current).toBe(false);
});

test('a different build on resume means an update is ready, and checking stops', async () => {
  const fetchFile = vi.fn(async () => ({ version: '1.1.0', build: 'new' }));
  const { result } = renderHook(() => useUpdateAvailable('old', fetchFile));
  await resume();
  expect(result.current).toBe(true);
  await resume();
  expect(fetchFile).toHaveBeenCalledTimes(1);
});

test('the same build is not an update', async () => {
  const fetchFile = vi.fn(async () => ({ version: '1.0.0', build: 'old' }));
  const { result } = renderHook(() => useUpdateAvailable('old', fetchFile));
  await resume();
  expect(result.current).toBe(false);
});

test('going to the background does not check', async () => {
  const fetchFile = vi.fn(async () => ({ build: 'new' }));
  renderHook(() => useUpdateAvailable('old', fetchFile));
  setVisibility('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  await act(async () => {});
  expect(fetchFile).not.toHaveBeenCalled();
});

test('a failed or malformed fetch is quietly nothing, and the next resume tries again', async () => {
  const fetchFile = vi
    .fn<() => Promise<unknown>>()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce('<!doctype html>')
    .mockResolvedValueOnce({ build: 'new' });
  const { result } = renderHook(() => useUpdateAvailable('old', fetchFile));
  await resume();
  expect(result.current).toBe(false);
  await resume();
  expect(result.current).toBe(false);
  await resume();
  expect(result.current).toBe(true);
});

test('a dev build never checks', async () => {
  const fetchFile = vi.fn(async () => ({ build: 'new' }));
  const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
  renderHook(() => useUpdateAvailable('dev', fetchFile));
  await resume();
  expect(fetchFile).not.toHaveBeenCalled();
  expect(setIntervalSpy).not.toHaveBeenCalled();
});

test('polls every thirty minutes, but only while visible', async () => {
  const ticks: (() => void)[] = [];
  vi.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms: number) => {
    expect(ms).toBe(UPDATE_POLL_MS);
    ticks.push(fn);
    return 0;
  }) as typeof setInterval);
  const fetchFile = vi.fn(async () => ({ build: 'new' }));
  const { result } = renderHook(() => useUpdateAvailable('old', fetchFile));
  expect(ticks).toHaveLength(1);

  setVisibility('hidden');
  await act(async () => ticks[0]!());
  expect(fetchFile).not.toHaveBeenCalled();

  setVisibility('visible');
  await act(async () => ticks[0]!());
  expect(result.current).toBe(true);
});
