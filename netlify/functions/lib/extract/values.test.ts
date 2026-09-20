// @vitest-environment node
import { expect, test } from 'vitest';
import { blockText, cleanText } from './values';

test('nested elements are read once, not once per enclosing div', () => {
  expect(cleanText('<div><div>a</div><div>b</div></div>')).toBe('ab');
  expect(blockText('<div><div>a</div><p>b</p></div>')).toBe('a\nb');
});
