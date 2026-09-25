// REL-01: what changed in each release, newest first, in words a household
// using the app would recognise. Only what a user would notice: no refactors,
// no task ids. See CLAUDE.md "Release notes" for when and how to add a line.
//
// Work merged but not released goes under a `{ version: 'next', date: '' }`
// entry at the top, which the app never shows. Releasing renames it, dates it,
// and bumps package.json in the same commit; notes.test.ts holds the two
// together.
import type { Release } from '@/lib/releases';

export const RELEASE_NOTES: Release[] = [
  {
    version: '1.0.0',
    date: '2026-09-25',
    new: ['See what changed each time Basketful updates. It is in Settings too.'],
    fixed: [],
  },
];
