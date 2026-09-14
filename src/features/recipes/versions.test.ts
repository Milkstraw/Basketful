import { describe, expect, test } from 'vitest';
import { existingVariant, pickVersion, saveKinds, versionLabel, type VersionRef } from './versions';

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

describe('saveKinds (spec 4.6)', () => {
  const base = { ...original, is_locked: false, created_by: 'me' };
  test('own manual original: Update original and Save as our version', () => {
    expect(saveKinds(base, 'me')).toEqual(['original', 'variant']);
  });
  test('imported (locked) original: only a variant', () => {
    expect(saveKinds({ ...base, is_locked: true }, 'me')).toEqual(['variant']);
  });
  test('someone else wrote the original: only a variant', () => {
    expect(saveKinds(base, 'partner')).toEqual(['variant']);
    expect(saveKinds(base, null)).toEqual(['variant']);
  });
  test('editing the variant itself saves the variant', () => {
    expect(saveKinds({ ...ours, is_locked: false, created_by: 'me' }, 'me')).toEqual(['variant']);
  });
});

test('existingVariant finds the household variant', () => {
  expect(existingVariant(all)).toBe(ours);
  expect(existingVariant([original, mine])).toBeUndefined();
});
