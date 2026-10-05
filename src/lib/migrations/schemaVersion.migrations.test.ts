import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { LEGACY_MIGRATIONS, latestMigrationNumber, recordingProblems } from './schemaVersion';

const dir = resolve('supabase/migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql'));

// The rule that makes the app's check work: every migration says it ran.
test('every migration after 0031 ends by recording its own number', () => {
  const problems = files.flatMap((f) =>
    recordingProblems(f, readFileSync(resolve(dir, f), 'utf8')),
  );
  expect(problems).toEqual([]);
});

test('the legacy list names real files, so a rename cannot hide a migration from the rule', () => {
  expect(LEGACY_MIGRATIONS.filter((f) => !files.includes(f))).toEqual([]);
});

// The build bakes this number in (vite.config.ts); the database reports the
// same one once the newest migration has run.
test('the build expects the number of the newest migration file', () => {
  expect(__SCHEMA_VERSION__).toBe(latestMigrationNumber(files));
});
