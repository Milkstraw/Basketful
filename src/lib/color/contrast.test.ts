import { describe, expect, test } from 'vitest';
import { blendOver, contrastRatio, relativeLuminance } from './contrast';

describe('relativeLuminance', () => {
  test('black is 0, white is 1', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBe(1);
  });
});

describe('contrastRatio', () => {
  test('black on white is the maximum, 21:1', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
  });

  test('a color against itself is 1:1', () => {
    expect(contrastRatio('#8B9B6C', '#8B9B6C')).toBeCloseTo(1, 5);
  });

  test('is symmetric', () => {
    expect(contrastRatio('#1E1B18', '#F4EDE8')).toBeCloseTo(contrastRatio('#F4EDE8', '#1E1B18'), 5);
  });
});

describe('blendOver', () => {
  test('alpha 1 is just the foreground', () => {
    expect(blendOver('#FF0000', '#00FF00', 1)).toBe('#ff0000');
  });

  test('alpha 0 is just the background', () => {
    expect(blendOver('#FF0000', '#00FF00', 0)).toBe('#00ff00');
  });

  test('alpha 0.5 is the midpoint', () => {
    expect(blendOver('#FFFFFF', '#000000', 0.5)).toBe('#808080');
  });
});
