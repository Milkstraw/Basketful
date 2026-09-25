import { describe, expect, test } from 'vitest';
import {
  compareVersions,
  isDifferentBuild,
  parseVersion,
  releasedNotes,
  shouldRecordSeen,
  unseenReleases,
  type Release,
} from './releases';

const release = (version: string, date: string): Release => ({
  version,
  date,
  new: [`new in ${version}`],
  fixed: [],
});

const notes: Release[] = [
  release('next', ''),
  release('1.2.0', '2026-11-01'),
  release('1.1.0', '2026-10-15'),
  release('1.0.0', '2026-09-25'),
];

const versions = (list: Release[]) => list.map((r) => r.version);

describe('parseVersion', () => {
  test('reads major.minor.patch', () => {
    expect(parseVersion('1.10.3')).toEqual([1, 10, 3]);
  });

  test.each([null, undefined, '', 'next', '1.0', 'v1.0.0', '1.0.0-beta', 'dev'])(
    'refuses %s',
    (value) => {
      expect(parseVersion(value)).toBeNull();
    },
  );
});

describe('compareVersions', () => {
  test('orders numerically, not as text', () => {
    expect(compareVersions([1, 10, 0], [1, 9, 0])).toBeGreaterThan(0);
    expect(compareVersions([1, 0, 9], [1, 1, 0])).toBeLessThan(0);
    expect(compareVersions([2, 0, 0], [1, 99, 99])).toBeGreaterThan(0);
    expect(compareVersions([1, 2, 3], [1, 2, 3])).toBe(0);
  });
});

test('releasedNotes drops the unreleased entry', () => {
  expect(versions(releasedNotes(notes))).toEqual(['1.2.0', '1.1.0', '1.0.0']);
});

describe('unseenReleases', () => {
  const longAgo = '2026-01-01T12:00:00Z';

  test('everything after the stored version, up to the running one', () => {
    expect(versions(unseenReleases(notes, '1.2.0', '1.0.0', longAgo))).toEqual(['1.2.0', '1.1.0']);
  });

  test('nothing once the running version is seen', () => {
    expect(unseenReleases(notes, '1.2.0', '1.2.0', longAgo)).toEqual([]);
  });

  test('a stale build shows nothing a newer device already saw', () => {
    expect(unseenReleases(notes, '1.1.0', '1.2.0', longAgo)).toEqual([]);
  });

  test('never a release newer than the build that is running', () => {
    expect(versions(unseenReleases(notes, '1.1.0', '1.0.0', longAgo))).toEqual(['1.1.0']);
  });

  test('no stored version: releases dated after the account was created', () => {
    expect(versions(unseenReleases(notes, '1.2.0', null, longAgo))).toEqual([
      '1.2.0',
      '1.1.0',
      '1.0.0',
    ]);
    expect(versions(unseenReleases(notes, '1.2.0', null, '2026-10-01T09:00:00Z'))).toEqual([
      '1.2.0',
      '1.1.0',
    ]);
  });

  test('a new account sees no backlog, including a release made the same day', () => {
    expect(unseenReleases(notes, '1.2.0', null, '2026-11-01T23:00:00Z')).toEqual([]);
    expect(unseenReleases(notes, '1.2.0', null, '2026-11-20T09:00:00Z')).toEqual([]);
  });

  test('a stored value that does not parse counts as none', () => {
    expect(versions(unseenReleases(notes, '1.2.0', 'garbage', '2026-10-20T00:00:00Z'))).toEqual([
      '1.2.0',
    ]);
  });

  test('a running build with no version shows nothing', () => {
    expect(unseenReleases(notes, 'dev', null, longAgo)).toEqual([]);
  });
});

describe('shouldRecordSeen', () => {
  test('records when nothing is stored, or the stored version is older', () => {
    expect(shouldRecordSeen('1.0.0', null)).toBe(true);
    expect(shouldRecordSeen('1.1.0', '1.0.0')).toBe(true);
    expect(shouldRecordSeen('1.1.0', 'garbage')).toBe(true);
  });

  test('never records the same or an older version', () => {
    expect(shouldRecordSeen('1.1.0', '1.1.0')).toBe(false);
    expect(shouldRecordSeen('1.0.0', '1.1.0')).toBe(false);
  });

  test('never records a build with no version', () => {
    expect(shouldRecordSeen('dev', null)).toBe(false);
  });
});

describe('isDifferentBuild', () => {
  test('a different build is waiting', () => {
    expect(isDifferentBuild('abc', { version: '1.0.0', build: 'def' })).toBe(true);
  });

  test('the same build is not', () => {
    expect(isDifferentBuild('abc', { version: '1.0.0', build: 'abc' })).toBe(false);
  });

  test.each([null, undefined, 'abc', 42, {}, { build: 7 }, { build: '' }, { build: 'dev' }])(
    'a file that is not ours (%o) is not',
    (file) => {
      expect(isDifferentBuild('abc', file)).toBe(false);
    },
  );

  test('a dev build never looks', () => {
    expect(isDifferentBuild('dev', { build: 'def' })).toBe(false);
    expect(isDifferentBuild('', { build: 'def' })).toBe(false);
  });
});
