import { expect, test } from 'vitest';
import { compareVersions, parseVersion, releasedNotes } from '@/lib/releases';
import { RELEASE_NOTES } from './notes';

// vite.config.ts reads VITE_APP_VERSION from package.json, for the app and for
// this suite alike. The build shows that version; the notes have to describe it.
test('the newest released entry is the version in package.json', () => {
  expect(import.meta.env.VITE_APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  expect(releasedNotes(RELEASE_NOTES)[0]?.version).toBe(import.meta.env.VITE_APP_VERSION);
});

test('an unreleased entry can only sit at the top, and only once', () => {
  const unreleased = RELEASE_NOTES.flatMap((r, i) => (r.version === 'next' ? [i] : []));
  expect(unreleased.every((i) => i === 0)).toBe(true);
  expect(unreleased.length).toBeLessThanOrEqual(1);
});

test('every other entry is a version, newest first, with a date', () => {
  const released = RELEASE_NOTES.filter((r) => r.version !== 'next');
  expect(released.every((r) => parseVersion(r.version))).toBe(true);
  released.slice(1).forEach((older, i) => {
    const newer = released[i]!;
    expect(
      compareVersions(parseVersion(newer.version)!, parseVersion(older.version)!),
    ).toBeGreaterThan(0);
    expect(newer.date >= older.date).toBe(true);
  });
  for (const r of released) {
    expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(Date.parse(r.date))).toBe(false);
  }
});

test('every release says something, and every line is a sentence', () => {
  for (const r of releasedNotes(RELEASE_NOTES)) {
    expect(r.new.length + r.fixed.length).toBeGreaterThan(0);
    for (const line of [...r.new, ...r.fixed]) {
      expect(line.trim()).toBe(line);
      expect(line).toMatch(/^[A-Z].*\.$/);
    }
  }
});

// CLAUDE.md: no emoji in the UI.
test('no emoji in the notes', () => {
  const text = RELEASE_NOTES.flatMap((r) => [...r.new, ...r.fixed]).join('\n');
  expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
});
