import { describe, expect, test } from 'vitest';
import { pickVersion, versionLabel, type VersionRef } from './versions';

const original: VersionRef = { id: 'o', kind: 'original', scope: 'household', scope_user_id: null };
const ours: VersionRef = { id: 'h', kind: 'variant', scope: 'household', scope_user_id: null };
const mine: VersionRef = { id: 'u', kind: 'variant', scope: 'user', scope_user_id: 'me' };
const all = [original, ours, mine];

describe('pickVersion (spec 4.6 default view)', () => {
  test('no pref: own user variant, then household variant, then original', () => {
    expect(pickVersion(all, { userId: 'me' })).toBe(mine);
    expect(pickVersion(all, { userId: 'someone-else' })).toBe(ours);
    expect(pickVersion([original, ours], { userId: 'me' })).toBe(ours);
    expect(pickVersion([original], { userId: 'me' })).toBe(original);
  });

  test('a saved preference beats the default', () => {
    expect(pickVersion(all, { userId: 'me', prefVersionId: 'o' })).toBe(original);
  });

  test('?version= beats the preference', () => {
    expect(pickVersion(all, { userId: 'me', prefVersionId: 'o', queryVersionId: 'h' })).toBe(ours);
  });

  test('ids that are not visible versions fall through', () => {
    expect(pickVersion([original, ours], { prefVersionId: 'deleted', queryVersionId: 'bad' })).toBe(
      ours,
    );
  });
});

test('versionLabel', () => {
  expect(all.map(versionLabel)).toEqual(['Original', 'Our version', 'My version']);
});
