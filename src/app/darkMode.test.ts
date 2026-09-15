// P3-07/P3-02: dark mode values (spec 12) must clear WCAG AA 4.5:1 for body
// text. Reads the actual shipped tokens out of index.css (not a hand-copied
// duplicate) so this fails the moment someone edits a dark value without
// rechecking contrast. See the comment above the `@theme static` block in
// index.css for how each pairing here maps to real component usage, and for
// why the dark value lives inline in `light-dark(light, dark)` rather than
// in a separate block.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { AA_BODY_TEXT, blendOver, contrastRatio } from '../lib/color/contrast';

const css = readFileSync(resolve('src/index.css'), 'utf8');

function darkTokens(): Record<string, string> {
  const blockStart = css.indexOf('@theme static');
  expect(blockStart).toBeGreaterThan(-1);
  const block = css.slice(blockStart, css.indexOf('@layer base', blockStart));
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(
    /--color-([\w-]+):\s*light-dark\(\s*#[0-9a-fA-F]{6}\s*,\s*(#[0-9a-fA-F]{6})\s*\)/g,
  )) {
    const [, name, hex] = match;
    if (name && hex) tokens[name] = hex;
  }
  return tokens;
}

const t = darkTokens();

/** Looks up a token, failing loudly (not with a TS `undefined`) if it's missing. */
function at(key: string): string {
  const hex = t[key];
  if (!hex) throw new Error(`dark mode token "${key}" not found in index.css`);
  return hex;
}

const backgroundTokens = Object.keys(t).filter(
  (k) =>
    k.startsWith('card-') ||
    k.startsWith('aisle-') ||
    ['bg-top', 'bg-bottom', 'surface', 'sand', 'blush'].includes(k),
);
const cardTints = Object.keys(t).filter((k) => k.startsWith('card-') && !k.endsWith('circle'));
const aisleTints = Object.keys(t).filter((k) => k.startsWith('aisle-'));

describe('dark mode tokens parsed from index.css', () => {
  test('found the full section 12 palette', () => {
    expect(backgroundTokens.length).toBeGreaterThanOrEqual(29); // 5 core + 6 card + 12 aisle + 6 circles
    expect(cardTints).toHaveLength(6);
    expect(aisleTints).toHaveLength(12);
  });

  // Card and library rows render titles as `text-ink` at full opacity
  // directly on these backgrounds.
  test.each(backgroundTokens)('ink is AA-legible on %s', (bg) => {
    expect(contrastRatio(at('ink'), at(bg))).toBeGreaterThanOrEqual(AA_BODY_TEXT);
  });

  // Recipe card meta text is `text-ink/70` (LibraryPage, PlanPage) over the
  // card's own tint.
  test.each(cardTints)('ink at 70%% opacity is AA-legible on card %s', (bg) => {
    const blended = blendOver(at('ink'), at(bg), 0.7);
    expect(contrastRatio(blended, at(bg))).toBeGreaterThanOrEqual(AA_BODY_TEXT);
  });

  // Shopping aisle labels are `text-ink/60` (ShoppingPage) over the aisle tint.
  test.each(aisleTints)('ink at 60%% opacity is AA-legible on aisle %s', (bg) => {
    const blended = blendOver(at('ink'), at(bg), 0.6);
    expect(contrastRatio(blended, at(bg))).toBeGreaterThanOrEqual(AA_BODY_TEXT);
  });

  // `muted` is only ever used on the neutral backgrounds (eyebrow labels,
  // secondary text on surface/bg rows), never directly on a tint.
  test.each(['bg-top', 'bg-bottom', 'surface'])('muted is AA-legible on %s', (bg) => {
    expect(contrastRatio(at('muted'), at(bg))).toBeGreaterThanOrEqual(AA_BODY_TEXT);
  });

  test.each(['surface', 'bg-top'])('olive-ink is AA-legible on %s', (bg) => {
    expect(contrastRatio(at('olive-ink'), at(bg))).toBeGreaterThanOrEqual(AA_BODY_TEXT);
  });

  test.each(['surface', 'bg-top'])('warn text is AA-legible on %s', (bg) => {
    expect(contrastRatio(at('warn'), at(bg))).toBeGreaterThanOrEqual(AA_BODY_TEXT);
  });

  test.each(['surface', 'bg-top'])('danger text is AA-legible on %s', (bg) => {
    expect(contrastRatio(at('danger'), at(bg))).toBeGreaterThanOrEqual(AA_BODY_TEXT);
  });
});
