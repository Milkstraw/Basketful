import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkClaims, parseClaims } from './claims';

const table = (...rows: string[]) =>
  ['| Number | Issue | Name | Status |', '| --- | --- | --- | --- |', ...rows].join('\n');

const check = (markdown: string, files: string[]) => {
  const { claims, problems } = parseClaims(markdown);
  return [...problems, ...checkClaims(claims, files)];
};

describe('parseClaims', () => {
  test('reads rows and skips the header and the rule', () => {
    const { claims, problems } = parseClaims(
      table('| 0029 | #61 | week start dow | merged |', '| 0030 | #72 | household | claimed |'),
    );
    expect(problems).toEqual([]);
    expect(claims).toEqual([
      { number: '0029', issue: '#61', name: 'week start dow', status: 'merged' },
      { number: '0030', issue: '#72', name: 'household', status: 'claimed' },
    ]);
  });

  test('names a row it cannot read or a status it does not know', () => {
    const { problems } = parseClaims(
      table(
        '| 0029 | #61 | week start dow | shipped |',
        '| 31 | #69 | notes | merged |',
        '| 0032 |',
      ),
    );
    expect(problems).toHaveLength(3);
    expect(problems.join('\n')).toContain('0029 has status "shipped"');
    expect(problems.join('\n')).toContain('"31" is not a four-digit number');
    expect(problems.join('\n')).toContain('cannot read the row "| 0032 |"');
  });

  test('text outside the table is not a row', () => {
    expect(parseClaims('0028 has a seed test.\n\n- 0030 is claimed.').claims).toEqual([]);
  });
});

describe('checkClaims', () => {
  const rows = table('| 0029 | #61 | a | merged |', '| 0030 | #72 | b | claimed |');

  test('a file with a merged row, and a claim with no file, are fine', () => {
    expect(check(rows, ['0029_a.sql', 'notes.txt'])).toEqual([]);
  });

  test('names a migration file with no row', () => {
    const problems = check(rows, ['0029_a.sql', '0031_c.sql']);
    expect(problems).toEqual(['0031_c.sql has no row in supabase/migrations/CLAIMS.md']);
  });

  test('names a file the CLI would apply but this check cannot number', () => {
    const problems = check(rows, ['0029_a.sql', '030_b.sql', '0031-c.sql', '0031_C.sql']);
    expect(problems).toEqual([
      '030_b.sql is not named NNNN_name.sql (four digits, then lowercase words)',
      '0031-c.sql is not named NNNN_name.sql (four digits, then lowercase words)',
      '0031_C.sql is not named NNNN_name.sql (four digits, then lowercase words)',
    ]);
  });

  test('names a number that has two rows', () => {
    const problems = check(
      table('| 0030 | #72 | b | claimed |', '| 0030 | #86 | c | claimed |'),
      [],
    );
    expect(problems).toEqual(['supabase/migrations/CLAIMS.md: 0030 has 2 rows (#72 and #86)']);
  });

  test('names a number that two files share', () => {
    const problems = check(rows, ['0029_a.sql', '0029_b.sql']);
    expect(problems).toEqual(['0029 is used by 0029_a.sql and 0029_b.sql']);
  });

  test('a file whose row still says claimed is named', () => {
    const problems = check(rows, ['0029_a.sql', '0030_b.sql']);
    expect(problems).toEqual([
      '0030_b.sql exists but 0030 is still "claimed" in supabase/migrations/CLAIMS.md',
    ]);
  });

  test('a merged row with no file is named', () => {
    const problems = check(rows, []);
    expect(problems).toEqual([
      'supabase/migrations/CLAIMS.md: 0029 says merged but has no file in supabase/migrations',
    ]);
  });
});

// The real table against the real directory: the check that stops two specs
// taking one number.
test('supabase/migrations/CLAIMS.md accounts for every migration file', () => {
  const dir = resolve('supabase/migrations');
  const markdown = readFileSync(resolve(dir, 'CLAIMS.md'), 'utf8');
  expect(check(markdown, readdirSync(dir))).toEqual([]);
});
