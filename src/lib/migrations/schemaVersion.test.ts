import { describe, expect, test } from 'vitest';
import {
  isBehind,
  latestMigrationNumber,
  LEGACY_MIGRATIONS,
  migrationNumber,
  recordedNumber,
  recordingProblems,
} from './schemaVersion';

describe('migrationNumber and latestMigrationNumber', () => {
  test('read the number off a migration file name', () => {
    expect(migrationNumber('0032_schema_info.sql')).toBe(32);
    expect(migrationNumber('CLAIMS.md')).toBeNull();
    expect(migrationNumber('032_x.sql')).toBeNull();
  });

  test('the highest wins, whatever the order, and files that are not migrations are ignored', () => {
    expect(
      latestMigrationNumber(['0031_a.sql', 'CLAIMS.md', '0033_c.sql', '0002_b.sql', 'notes.txt']),
    ).toBe(33);
    expect(latestMigrationNumber([])).toBe(0);
  });
});

describe('recordedNumber', () => {
  test('reads the last statement', () => {
    expect(recordedNumber('create table t ();\nselect public.record_schema_version(33);\n')).toBe(
      33,
    );
  });

  test('ignores comments and spacing, and the case of the keywords', () => {
    const sql = `create table t ();
-- done
SELECT  public.record_schema_version( 33 ) ;
/* the end */
-- really`;
    expect(recordedNumber(sql)).toBe(33);
  });

  test('a call that is not last does not count', () => {
    expect(
      recordedNumber('select public.record_schema_version(33);\ncreate table t ();'),
    ).toBeNull();
  });

  test('nor does one inside a comment, or one for another schema', () => {
    expect(
      recordedNumber('create table t ();\n-- select public.record_schema_version(33);'),
    ).toBeNull();
    expect(
      recordedNumber('create table t ();\nselect other.record_schema_version(33);'),
    ).toBeNull();
  });

  test('a -- or /* inside a string or a dollar-quoted body is not a comment', () => {
    expect(
      recordedNumber("insert into t values ('a--b'); select public.record_schema_version(33);"),
    ).toBe(33);
    expect(
      recordedNumber(
        "insert into t values ('it''s /* odd'); select public.record_schema_version(33);",
      ),
    ).toBe(33);
    expect(
      recordedNumber(
        "create function f() returns text language sql as $f$ select '--'; $f$;\nselect public.record_schema_version(33);",
      ),
    ).toBe(33);
  });

  test('a function body that ends the file is not the call', () => {
    expect(
      recordedNumber('create function f() returns void language sql as $$ select 1; $$;'),
    ).toBeNull();
  });
});

describe('recordingProblems', () => {
  const ok = 'create table t ();\nselect public.record_schema_version(33);';

  test('a migration that records its own number is fine', () => {
    expect(recordingProblems('0033_thing.sql', ok)).toEqual([]);
  });

  test('names a migration that does not record', () => {
    expect(recordingProblems('0033_thing.sql', 'create table t ();')).toEqual([
      '0033_thing.sql must end with: select public.record_schema_version(33);',
    ]);
  });

  test("names a migration that records another file's number", () => {
    expect(recordingProblems('0034_thing.sql', ok)).toEqual([
      '0034_thing.sql records 33; it must end with record_schema_version(34);',
    ]);
  });

  test('a migration before the recorder exists is named, with what to do', () => {
    const [problem] = recordingProblems(
      '0030_late.sql',
      'select public.record_schema_version(30);',
    );
    expect(problem).toContain('0030_late.sql is numbered below 32');
    expect(problem).toContain('Renumber');
  });

  test('a file the CLI would apply but this cannot number is named', () => {
    for (const file of ['0033_add-thing.sql', '033_thing.sql', '0033_Thing.sql']) {
      expect(recordingProblems(file, ok)).toEqual([
        `${file} is not named NNNN_name.sql (four digits, then lowercase words and underscores)`,
      ]);
    }
    expect(recordingProblems('CLAIMS.md', '')).toEqual([]);
  });

  test('the legacy migrations are exempt, and nothing newer is', () => {
    expect(LEGACY_MIGRATIONS).toContain('0031_last_seen_version.sql');
    expect(LEGACY_MIGRATIONS).not.toContain('0032_schema_info.sql');
    expect(
      recordingProblems('0031_last_seen_version.sql', 'alter table t add column c int;'),
    ).toEqual([]);
  });
});

describe('isBehind', () => {
  test('up to date, ahead, behind, and unknown', () => {
    expect(isBehind(33, 33)).toBe(false);
    expect(isBehind(33, 34)).toBe(false);
    expect(isBehind(33, 32)).toBe(true);
    expect(isBehind(33, null)).toBe(true);
  });
});
