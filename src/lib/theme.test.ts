import { describe, expect, test } from 'vitest';
import { applyTheme, getStoredTheme, setTheme } from './theme';

function fakeStorage(initial: Record<string, string> = {}) {
  const store = { ...initial };
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    read: () => store,
  };
}

function fakeRoot() {
  const attrs: Record<string, string> = {};
  return {
    setAttribute: (name: string, value: string) => {
      attrs[name] = value;
    },
    removeAttribute: (name: string) => {
      delete attrs[name];
    },
    attrs,
  };
}

describe('getStoredTheme', () => {
  test('defaults to system when nothing stored', () => {
    expect(getStoredTheme(fakeStorage())).toBe('system');
  });

  test('reads a valid stored value', () => {
    expect(getStoredTheme(fakeStorage({ 'basketful-theme': 'dark' }))).toBe('dark');
  });

  test('falls back to system for a garbage stored value', () => {
    expect(getStoredTheme(fakeStorage({ 'basketful-theme': 'purple' }))).toBe('system');
  });

  test('falls back to system when storage throws (private mode)', () => {
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
    };
    expect(getStoredTheme(throwing)).toBe('system');
  });
});

describe('applyTheme', () => {
  test('system removes the data-theme attribute', () => {
    const root = fakeRoot();
    root.attrs['data-theme'] = 'dark';
    applyTheme('system', root);
    expect(root.attrs['data-theme']).toBeUndefined();
  });

  test('light and dark set the attribute', () => {
    const root = fakeRoot();
    applyTheme('light', root);
    expect(root.attrs['data-theme']).toBe('light');
    applyTheme('dark', root);
    expect(root.attrs['data-theme']).toBe('dark');
  });
});

describe('setTheme', () => {
  test('persists and applies in one call', () => {
    const storage = fakeStorage();
    const root = fakeRoot();
    setTheme('dark', root, storage);
    expect(storage.read()['basketful-theme']).toBe('dark');
    expect(root.attrs['data-theme']).toBe('dark');
  });

  test('still applies when storage throws', () => {
    const root = fakeRoot();
    const throwing = {
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => setTheme('light', root, throwing)).not.toThrow();
    expect(root.attrs['data-theme']).toBe('light');
  });
});

describe('module defaults', () => {
  test('setTheme without args touches the real document and localStorage', () => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    setTheme('dark');
    expect(localStorage.getItem('basketful-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    setTheme('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });
});
