import { describe, expect, test } from 'vitest';
import { normalizeSourceUrl, sourceDomain } from './urls';

describe('normalizeSourceUrl', () => {
  // Spec section 10: dedupe.
  test('www, utm params, trailing slash, and fragment all normalize away', () => {
    expect(normalizeSourceUrl('https://www.example.com/recipe/?utm_source=x#top')).toBe(
      normalizeSourceUrl('https://example.com/recipe'),
    );
  });

  test.each([
    ['HTTPS://WWW.Example.COM/Recipe', 'example.com/Recipe'],
    ['http://example.com/recipe', 'example.com/recipe'],
    ['https://example.com/r?id=4&fbclid=abc&ref=pin&utm_medium=s', 'example.com/r?id=4'],
    ['https://example.com/', 'example.com'],
    ['https://example.com:8443/r//', 'example.com:8443/r'],
    ['  https://example.com/r  ', 'example.com/r'],
  ])('%s -> %s', (raw, expected) => {
    expect(normalizeSourceUrl(raw)).toBe(expected);
  });

  test('keeps meaningful query params and path case', () => {
    expect(normalizeSourceUrl('https://example.com/Recipe?id=1')).not.toBe(
      normalizeSourceUrl('https://example.com/recipe?id=2'),
    );
  });

  test('not an http(s) URL is null', () => {
    expect(normalizeSourceUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeSourceUrl('pasta')).toBeNull();
  });
});

test('sourceDomain', () => {
  expect(sourceDomain('https://www.Allrecipes.com/recipe/1')).toBe('allrecipes.com');
  expect(sourceDomain('nope')).toBeNull();
});
