import { describe, expect, test } from 'vitest';
import { chipState, overridesFrom, tagRows, toggleTag } from './selection';

describe('tagRows', () => {
  test('detected tags are auto rows', () => {
    expect(tagRows(['mexican'], {})).toEqual([
      { tag_id: 'mexican', source: 'auto', is_suppressed: false },
    ]);
  });

  test('removing a detected tag keeps a suppressed row; adding one makes a user row', () => {
    expect(tagRows(['mexican', 'soup'], { soup: 'removed', tacos: 'user' })).toEqual([
      { tag_id: 'mexican', source: 'auto', is_suppressed: false },
      { tag_id: 'soup', source: 'auto', is_suppressed: true },
      { tag_id: 'tacos', source: 'user', is_suppressed: false },
    ]);
  });

  test('removing a tag that was never detected leaves no row', () => {
    expect(tagRows([], { soup: 'removed' })).toEqual([]);
  });
});

describe('toggleTag', () => {
  test('off -> user -> off', () => {
    let o = toggleTag('tacos', false, [], {});
    expect(chipState('tacos', [], o)).toBe('user');
    o = toggleTag('tacos', false, [], o);
    expect(chipState('tacos', [], o)).toBe('off');
    expect(o).toEqual({});
  });

  test('a detected tag is removed on tap and comes back as user on the next', () => {
    let o = toggleTag('mexican', false, ['mexican'], {});
    expect(chipState('mexican', ['mexican'], o)).toBe('off');
    o = toggleTag('mexican', false, ['mexican'], o);
    expect(chipState('mexican', ['mexican'], o)).toBe('user');
  });

  test('an auto diet tag is confirmed on the first tap, removed on the second', () => {
    let o = toggleTag('vegan', true, ['vegan'], {});
    expect(chipState('vegan', ['vegan'], o)).toBe('user');
    o = toggleTag('vegan', true, ['vegan'], o);
    expect(tagRows(['vegan'], o)).toEqual([
      { tag_id: 'vegan', source: 'auto', is_suppressed: true },
    ]);
  });

  test('a user choice survives a change in what is detected', () => {
    const o = toggleTag('soup', false, ['soup'], {});
    expect(tagRows([], o)).toEqual([]);
    expect(tagRows(['soup'], o)).toEqual([{ tag_id: 'soup', source: 'auto', is_suppressed: true }]);
  });
});

test('overridesFrom round-trips through tagRows for the same detection', () => {
  const saved = [
    { tag_id: 'mexican', source: 'auto' as const, is_suppressed: false },
    { tag_id: 'grill', source: 'auto' as const, is_suppressed: true },
    { tag_id: 'soup', source: 'user' as const, is_suppressed: false },
  ];
  const overrides = overridesFrom(saved);
  expect(overrides).toEqual({ grill: 'removed', soup: 'user' });
  expect(tagRows(['mexican', 'grill'], overrides)).toEqual(saved);
});
