// #77: Settings → Default servings is gone, and nothing in the app reads the
// column it edited. The column itself stays (no migration); the export still
// carries it because it dumps the whole household row.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

const SRC = resolve(__dirname, '../..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

test('no app code reads default_servings, and Settings has no Default servings row', () => {
  const generated = join(SRC, 'types', 'database.ts');
  const readers = sources(SRC)
    .filter((path) => path !== generated)
    .filter((path) =>
      /default_servings|defaultServings|Default servings/.test(readFileSync(path, 'utf8')),
    )
    .map((path) => path.slice(SRC.length + 1));
  expect(readers).toEqual([]);
});
