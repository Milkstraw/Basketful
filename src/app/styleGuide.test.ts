// #138: docs/STYLE.md documents every color token and a contrast ratio for every
// pair it permits. This holds both to src/index.css, so the guide cannot drift
// from what ships: change a token and this names the rows to update.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { blendOver, contrastRatio } from '../lib/color/contrast';

const css = readFileSync(resolve('src/index.css'), 'utf8');
const guide = readFileSync(resolve('docs/STYLE.md'), 'utf8');

type Theme = Record<string, string>;
const light: Theme = {};
const dark: Theme = {};
const themeBlock = css.slice(css.indexOf('@theme static'), css.indexOf('@layer base'));
for (const m of themeBlock.matchAll(
  /--color-([\w-]+):\s*(?:light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)|(#[0-9a-f]{6}))/gi,
)) {
  light[m[1]!] = (m[2] ?? m[4]!).toLowerCase();
  dark[m[1]!] = (m[3] ?? m[4]!).toLowerCase();
}

// | `ink` | `#1E1B18` | `#F1EDEA` | ...
const tokenRows = [
  ...guide.matchAll(/^\|\s*`([a-z-]+)`\s*\|\s*`(#[0-9a-f]{6})`\s*\|\s*`(#[0-9a-f]{6})`\s*\|/gim),
].map(([, name, l, d]) => ({ name: name!, light: l!.toLowerCase(), dark: d!.toLowerCase() }));

// | `ink@70` | `card-coral` | 4.11 | 4.70 | 4.5 | below |
const contrastRows = [
  ...guide.matchAll(
    /^\|\s*`([a-z@\d-]+)`\s*\|\s*`([a-z@\d-]+)`\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*(ok|below)\s*\|/gim,
  ),
].map(([, fg, bg, l, d, min, status]) => ({
  fg: fg!,
  bg: bg!,
  light: l!,
  dark: d!,
  min: Number(min),
  status: status!,
}));

/** `name` or `name@NN` (NN% opacity over `over`). */
function color(spec: string, theme: Theme, over: string): string {
  const [name, alpha] = spec.split('@');
  const hex = theme[name!];
  if (!hex) throw new Error(`no token "${name}" in src/index.css`);
  return alpha ? blendOver(hex, over, Number(alpha) / 100) : hex;
}

/** Ratio of fg on bg; a translucent bg is flattened over surface first. */
function ratio(fg: string, bg: string, theme: Theme): number {
  const ground = color(bg, theme, theme.surface!);
  return contrastRatio(color(fg, theme, ground), ground);
}

const floor2 = (n: number) => (Math.floor(n * 100) / 100).toFixed(2);

/** Body rows of every table in the guide whose header row matches `header`. */
function tableRows(header: RegExp): string[] {
  const lines = guide.split('\n');
  const rows: string[] = [];
  lines.forEach((line, i) => {
    if (!header.test(line)) return;
    for (let j = i + 2; lines[j]?.startsWith('|'); j++) rows.push(lines[j]!);
  });
  return rows;
}

describe('docs/STYLE.md color tokens', () => {
  test('parsed both sources', () => {
    expect(Object.keys(light).length).toBeGreaterThanOrEqual(36);
    expect(tokenRows.length).toBeGreaterThanOrEqual(36);
  });

  // A row the pattern above cannot read would otherwise go unchecked.
  test('every row of the Token | Light | Dark tables is checked', () => {
    expect(tableRows(/^\|\s*Token\s*\|\s*Light\s*\|\s*Dark\s*\|/)).toHaveLength(tokenRows.length);
  });

  test('documents every color token in src/index.css exactly once', () => {
    const documented = tokenRows.map((r) => r.name).sort();
    expect(documented).toEqual(Object.keys(light).sort());
  });

  test.each(tokenRows)('$name matches src/index.css in light and dark', (row) => {
    expect({ light: row.light, dark: row.dark }).toEqual({
      light: light[row.name],
      dark: dark[row.name],
    });
  });
});

describe('docs/STYLE.md contrast table', () => {
  test('has rows', () => {
    expect(contrastRows.length).toBeGreaterThanOrEqual(80);
  });

  test('every row of the contrast tables is checked', () => {
    expect(tableRows(/^\|\s*(Text|Mark)\s*\|\s*On\s*\|/)).toHaveLength(contrastRows.length);
  });

  test.each(contrastRows)('$fg on $bg: ratios and status match the tokens', (row) => {
    const l = ratio(row.fg, row.bg, light);
    const d = ratio(row.fg, row.bg, dark);
    expect({ light: row.light, dark: row.dark, status: row.status }).toEqual({
      light: floor2(l),
      dark: floor2(d),
      status: l >= row.min && d >= row.min ? 'ok' : 'below',
    });
  });
});
