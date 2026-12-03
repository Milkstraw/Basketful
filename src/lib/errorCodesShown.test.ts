// #115: every error the app shows carries a code. These two scans fail the
// build when a new error toast or alert goes out without one.
// ponytail: a text scan, not a render; an alert built another way slips past.
import { expect, test } from 'vitest';

const sources = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**'],
  { query: '?raw', import: 'default', eager: true },
);

/** Messages about what was typed, not failures: they need no code. */
const INPUT_HINTS = new Set(['/src/features/recipes/IngredientPreview.tsx']);

test('every error toast goes through toastError, which adds the code', () => {
  const offenders = Object.entries(sources)
    .filter(
      ([path, text]) => path !== '/src/components/toastError.tsx' && text.includes('toast.error('),
    )
    .map(([path]) => path);
  expect(offenders).toEqual([]);
});

test('every alert shows its code', () => {
  const offenders: string[] = [];
  for (const [path, text] of Object.entries(sources)) {
    if (INPUT_HINTS.has(path)) continue;
    // The tag that holds role="alert": no other tag may open between the two.
    const opens = [...text.matchAll(/<(\w+)\b(?:=>|[^<>])*?role="alert"/g)];
    if (opens.length !== text.split('role="alert"').length - 1) offenders.push(`${path} (unread)`);
    for (const open of opens) {
      const tag = open[1]!;
      // Opening and closing tags of the same name; a self-closing one never nests.
      const tags = new RegExp(`<(/?)${tag}\\b(?:=>|[^>])*?(/?)>`, 'g');
      tags.lastIndex = open.index + 1;
      let depth = 1;
      let end = text.length;
      for (const next of text.matchAll(tags)) {
        if (next.index <= open.index || next[2]) continue;
        depth += next[1] ? -1 : 1;
        if (depth === 0) {
          end = next.index;
          break;
        }
      }
      if (!/<(ErrorCode|LoadError)\b/.test(text.slice(open.index, end))) offenders.push(path);
    }
  }
  expect(offenders).toEqual([]);
});
