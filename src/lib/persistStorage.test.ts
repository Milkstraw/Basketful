import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const original = Object.getOwnPropertyDescriptor(navigator, 'storage');

function stubStorage(value: unknown) {
  Object.defineProperty(navigator, 'storage', { configurable: true, value });
}

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  if (original) Object.defineProperty(navigator, 'storage', original);
  else delete (navigator as { storage?: unknown }).storage;
});

/** The one JSON line requestPersistentStorage wrote. */
function loggedLine(): string {
  const [line] = vi.mocked(console.info).mock.calls[0] as [string];
  return line;
}

async function load() {
  return (await import('./persistStorage')).requestPersistentStorage;
}

test('asks once and logs the answer', async () => {
  const persist = vi.fn().mockResolvedValue(true);
  stubStorage({ persist });
  const request = await load();

  request();
  await vi.waitFor(() => expect(console.info).toHaveBeenCalled());
  expect(persist).toHaveBeenCalledTimes(1);
  const line = JSON.parse(loggedLine()) as Record<string, unknown>;
  expect(line).toMatchObject({ level: 'info', scope: 'storage.persist', granted: true });
});

test('a denial reaches the log too', async () => {
  stubStorage({ persist: vi.fn().mockResolvedValue(false) });
  const request = await load();
  request();
  await vi.waitFor(() => expect(console.info).toHaveBeenCalled());
  const line = JSON.parse(loggedLine()) as Record<string, unknown>;
  expect(line).toMatchObject({ scope: 'storage.persist', granted: false });
});

test('a second call does not ask again', async () => {
  const persist = vi.fn().mockResolvedValue(true);
  stubStorage({ persist });
  const request = await load();
  request();
  request();
  request();
  expect(persist).toHaveBeenCalledTimes(1);
});

test('a browser without it does not throw and says nothing', async () => {
  stubStorage(undefined);
  const request = await load();
  expect(() => request()).not.toThrow();
  expect(console.info).not.toHaveBeenCalled();
});

test('a browser with storage but no persist does not throw', async () => {
  stubStorage({});
  const request = await load();
  expect(() => request()).not.toThrow();
  expect(console.info).not.toHaveBeenCalled();
});

test('a persist() that rejects is logged, not thrown', async () => {
  stubStorage({ persist: vi.fn().mockRejectedValue(new Error('nope')) });
  const request = await load();
  request();
  await vi.waitFor(() => expect(console.info).toHaveBeenCalled());
  const line = JSON.parse(loggedLine()) as {
    granted: unknown;
    error: { message: string };
  };
  expect(line.granted).toBeNull();
  expect(line.error.message).toBe('nope');
});

test('a persist() that throws outright is logged, not thrown', async () => {
  // It runs before createRoot in main.tsx: a throw here is a blank page.
  stubStorage({
    persist: vi.fn(() => {
      throw new Error('SecurityError');
    }),
  });
  const request = await load();
  expect(() => request()).not.toThrow();
  const line = JSON.parse(loggedLine()) as { granted: unknown; error: { message: string } };
  expect(line.granted).toBeNull();
  expect(line.error.message).toBe('SecurityError');
});
