// Values that have to be written twice because one copy lives where the other
// cannot be imported: index.html's loading screen paints before the bundle (and
// its tokens) arrive, and CSS keyframes cannot read a TypeScript constant.
// Each pair is held together here, so retuning one without the other fails by
// name instead of shipping a flash of the old colour or a wash cut short.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LIST_MOTION } from '@/features/plans/listMotion';

const html = readFileSync('index.html', 'utf8');
const css = readFileSync('src/index.css', 'utf8');

/** The value of a token in src/index.css, as written. */
function token(name: string): string {
  const value = new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1];
  if (!value) throw new Error(`${name} is not in src/index.css`);
  return value.trim();
}

/** The body of one rule or keyframe-using selector in src/index.css. */
function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`${selector} is not in src/index.css`);
  return css.slice(start, css.indexOf('}', start));
}

test('the loading screen in index.html uses the page gradient, muted ink and olive', () => {
  // #143: `light-dark(a, b)` in both files, so dark mode is covered too.
  for (const name of ['--color-bg-top', '--color-bg-bottom', '--color-muted', '--color-olive']) {
    expect(html, `${name} changed in src/index.css but not in index.html`).toContain(token(name));
  }
});

test('the list keyframes run for as long as listMotion.ts says', () => {
  // #144: the timers that take the marks off are set from LIST_MOTION.
  expect(rule(".list-row[data-wash='olive']")).toContain(`${LIST_MOTION.wash}ms`);
  expect(rule(".list-row[data-wash='blush']")).toContain(`${LIST_MOTION.highlight}ms`);
  expect(rule('.list-initial')).toContain(`${LIST_MOTION.initial}ms`);
});
