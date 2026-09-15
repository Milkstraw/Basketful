// P3-02: dark mode override (spec 7 Settings, 12 "manual override"). Not a
// `user_settings` column — PLAN.md's data model (section 3) does not list
// one, so this is a per-device preference in localStorage, matching the
// spec-silent-choice rule in CLAUDE.md. Applying it goes through
// `document.documentElement`, not a `.dark` class: index.css's tokens read
// the `color-scheme` cascade (see the comment there), and `data-theme` is
// what flips that.
export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'basketful-theme';

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

/** Reads the stored preference, defaulting to 'system' for anything missing or invalid. */
export function getStoredTheme(storage: Pick<Storage, 'getItem'> = localStorage): ThemePreference {
  try {
    const value = storage.getItem(STORAGE_KEY);
    return isThemePreference(value) ? value : 'system';
  } catch {
    return 'system'; // storage blocked (private mode, etc.): fall back to system
  }
}

/**
 * Stores the preference and applies it to `root` immediately. `root` and
 * `storage` are injectable so the inline bootstrap script in index.html and
 * this module share the exact same logic without sharing a bundle.
 */
export function setTheme(
  theme: ThemePreference,
  root: Pick<HTMLElement, 'setAttribute' | 'removeAttribute'> = document.documentElement,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  try {
    storage.setItem(STORAGE_KEY, theme);
  } catch {
    // storage blocked: the choice still applies for this page load, just not remembered.
  }
  applyTheme(theme, root);
}

export function applyTheme(
  theme: ThemePreference,
  root: Pick<HTMLElement, 'setAttribute' | 'removeAttribute'> = document.documentElement,
): void {
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}
