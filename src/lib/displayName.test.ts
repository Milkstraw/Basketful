import { describe, expect, test } from 'vitest';
import { normalizeDisplayName } from './displayName';

describe('normalizeDisplayName', () => {
  test('trims', () => {
    expect(normalizeDisplayName('  Sarah ')).toEqual({ ok: true, value: 'Sarah' });
  });

  test('refuses empty and whitespace-only', () => {
    expect(normalizeDisplayName('')).toEqual({ ok: false, reason: 'empty' });
    expect(normalizeDisplayName('   ')).toEqual({ ok: false, reason: 'empty' });
  });

  test('accepts 30 characters and refuses 31', () => {
    expect(normalizeDisplayName('x'.repeat(30))).toEqual({ ok: true, value: 'x'.repeat(30) });
    expect(normalizeDisplayName('x'.repeat(31))).toEqual({ ok: false, reason: 'too-long' });
  });

  test('counts characters, not UTF-16 units', () => {
    const name = 'Zoë' + '𝒳'.repeat(27);
    expect(normalizeDisplayName(name)).toEqual({ ok: true, value: name });
  });

  test('refuses a newline or a tab inside the name', () => {
    expect(normalizeDisplayName('Will\nSmith')).toEqual({ ok: false, reason: 'control' });
    expect(normalizeDisplayName('Will\tSmith')).toEqual({ ok: false, reason: 'control' });
    expect(normalizeDisplayName('Will\u2028Smith')).toEqual({ ok: false, reason: 'control' });
  });

  test('accepts non-ASCII names', () => {
    expect(normalizeDisplayName('Zoë')).toEqual({ ok: true, value: 'Zoë' });
    expect(normalizeDisplayName('José')).toEqual({ ok: true, value: 'José' });
  });
});
