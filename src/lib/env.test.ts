import { expect, test } from 'vitest';
import { readConfig } from './env';

const GOOD = {
  VITE_SUPABASE_URL: 'https://abc.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon-key',
};

test('reads both variables and reports nothing missing', () => {
  expect(readConfig(GOOD)).toEqual({
    url: 'https://abc.supabase.co',
    anonKey: 'anon-key',
    missing: [],
  });
});

test('names each variable that is absent', () => {
  expect(readConfig({}).missing).toEqual(['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']);
  expect(readConfig({ ...GOOD, VITE_SUPABASE_ANON_KEY: undefined }).missing).toEqual([
    'VITE_SUPABASE_ANON_KEY',
  ]);
});

test('treats a blank or whitespace-only value as missing, not as a value', () => {
  // An env var set to "" on Netlify is the same mistake as not setting it, and
  // would otherwise reach createClient() and throw at module scope.
  expect(readConfig({ ...GOOD, VITE_SUPABASE_URL: '' }).missing).toEqual(['VITE_SUPABASE_URL']);
  expect(readConfig({ ...GOOD, VITE_SUPABASE_URL: '   ' }).missing).toEqual(['VITE_SUPABASE_URL']);
});

test('trims a stray newline off a pasted value', () => {
  expect(readConfig({ ...GOOD, VITE_SUPABASE_ANON_KEY: 'anon-key\n' }).anonKey).toBe('anon-key');
});

test('ignores a value that is not a string', () => {
  expect(readConfig({ ...GOOD, VITE_SUPABASE_URL: 42 }).missing).toEqual(['VITE_SUPABASE_URL']);
});
