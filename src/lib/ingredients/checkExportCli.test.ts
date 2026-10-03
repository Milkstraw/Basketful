// @vitest-environment node
// #90: `npm run check:export`, run as the real script on a made-up export. The
// export and the report are written outside the repository, as they must be.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

const SCRIPT = resolve('scripts/check-export.mjs');
let dir: string;

const exportFile = (steps: string[]) => ({
  format: 'basketful-export',
  version: 2,
  exported_at: '2026-10-01T12:00:00Z',
  counts: {},
  household: {},
  stores: [],
  tags: [],
  recipes: [
    { id: 'r1', household_id: 'h1', is_archived: false, created_at: '2026-09-01T00:00:00Z' },
  ],
  recipe_versions: [
    {
      id: 'v1',
      recipe_id: 'r1',
      kind: 'original',
      scope: 'household',
      scope_user_id: null,
      title: 'Garlic chicken',
      instructions: steps.map((text) => ({ text })),
    },
  ],
  recipe_ingredients: [
    {
      version_id: 'v1',
      position: 0,
      raw_text: '2 cloves garlic',
      name: 'garlic',
      quantity: 2,
      unit: 'clove',
    },
    {
      version_id: 'v1',
      position: 1,
      raw_text: '1 tsp nutmeg',
      name: 'nutmeg',
      quantity: 1,
      unit: 'tsp',
    },
  ],
  recipe_tags: [],
  ingredient_catalog: [],
  plans: [],
  plan_days: [],
  plan_recipes: [],
  plan_items: [],
});

const run = (...args: string[]) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd: resolve('.') });

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'basketful-check-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// Each run starts a Vite server, a couple of seconds on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

describe('check:export', () => {
  test('writes the report next to the export and prints the totals', () => {
    const input = join(dir, 'basketful-export-test.json');
    writeFileSync(input, JSON.stringify(exportFile(['Add the garlic.'])));
    const result = run(input);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('- Recipes: 1');
    expect(result.stdout).toContain('- Ingredients under a step: 1 of 2');
    const report = join(dir, 'basketful-export-test-check.md');
    expect(existsSync(report)).toBe(true);
    expect(readFileSync(report, 'utf8')).toContain('1. Add the garlic. → [2 cloves garlic]');
  });

  test('--compare prints only what changed', () => {
    const input = join(dir, 'compare.json');
    writeFileSync(input, JSON.stringify(exportFile(['Add the garlic.'])));
    expect(run(input).status).toBe(0);
    const first = join(dir, 'compare-check.md');

    const same = run(input, '--compare', first);
    expect(same.stdout).toContain('No changes');

    writeFileSync(input, JSON.stringify(exportFile(['Add the garlic and nutmeg.'])));
    const changed = run(input, '--compare', first);
    expect(changed.status).toBe(0);
    expect(changed.stdout).toContain(
      '+ 1. Add the garlic and nutmeg. → [2 cloves garlic] · [1 tsp nutmeg]',
    );
    expect(changed.stdout).toContain('- 1. Add the garlic. → [2 cloves garlic]');
    expect(changed.stdout).not.toContain('Totals:\n  + - Recipes');
  });

  test('refuses a report path inside the repository, says why, and writes nothing', () => {
    const input = join(dir, 'refuse.json');
    writeFileSync(input, JSON.stringify(exportFile(['Add the garlic.'])));
    const inRepo = resolve('refused-report.md');
    const result = run(input, '--out', inRepo);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('inside the repository');
    expect(result.stderr).toContain('household data');
    expect(existsSync(inRepo)).toBe(false);
    // The same through a folder that does not exist yet.
    expect(run(input, '--out', resolve('docs/new-folder/report.md')).status).toBe(2);
    expect(existsSync(resolve('docs/new-folder'))).toBe(false);
  });

  test('refuses an export kept inside the repository, since the default report would land beside it', () => {
    const result = run(resolve('package.json'));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('inside the repository');
  });

  test('says what is wrong with a missing file or an unknown option', () => {
    expect(run(join(dir, 'nope.json')).stderr).toContain('No such file');
    expect(run('--nope').stderr).toContain('Unknown option');
    expect(run().stderr).toContain('Usage');
  });

  test('a file that is not an export is named as such, and writes no report', () => {
    const input = join(dir, 'not-an-export.json');
    writeFileSync(input, '{"hello":1}');
    const result = run(input);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Could not check that export');
    expect(existsSync(join(dir, 'not-an-export-check.md'))).toBe(false);
  });
});
