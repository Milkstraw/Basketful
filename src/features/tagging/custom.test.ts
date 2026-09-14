import { expect, test } from 'vitest';
import { cleanTagLabel, findExistingTag, tagSlug } from './custom';
import type { TagDef } from './detect';

test.each([
  ['Date Night!', 'date-night'],
  ['  Crème brûlée ', 'creme-brulee'],
  ["Mom's recipes", 'mom-s-recipes'],
  ['!!!', ''],
])('tagSlug(%j) -> %j', (label, slug) => {
  expect(tagSlug(label)).toBe(slug);
});

test('cleanTagLabel collapses spaces and caps the length', () => {
  expect(cleanTagLabel('  date   night ')).toBe('date night');
  expect(cleanTagLabel('x'.repeat(60))).toHaveLength(40);
});

const vocabulary: TagDef[] = [
  { id: '1', family: 'cuisine', slug: 'mexican', label: 'Mexican', synonyms: ['tex-mex'] },
  { id: '2', family: 'other', slug: 'date-night', label: 'Date night', synonyms: [] },
];

test('findExistingTag matches label, synonym, or slug in any family', () => {
  expect(findExistingTag('mexican', vocabulary)?.id).toBe('1');
  expect(findExistingTag('Tex-Mex', vocabulary)?.id).toBe('1');
  expect(findExistingTag('date  night', vocabulary)?.id).toBe('2');
  expect(findExistingTag('Date-Night', vocabulary)?.id).toBe('2');
  expect(findExistingTag('Freezer friendly', vocabulary)).toBeUndefined();
  expect(findExistingTag('   ', vocabulary)).toBeUndefined();
});
