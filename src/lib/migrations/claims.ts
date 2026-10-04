// The migration claims table (supabase/migrations/CLAIMS.md), checked against
// the files in supabase/migrations. Pure: markdown and file names in, a list of
// problems out. Spec: issue #91.

export type ClaimStatus = 'claimed' | 'merged';

export interface Claim {
  number: string;
  issue: string;
  name: string;
  status: ClaimStatus;
}

const CLAIMS_FILE = 'supabase/migrations/CLAIMS.md';
const ROW = /^\|\s*(\d+)\s*\|([^|]*)\|([^|]*)\|\s*([^|]*?)\s*\|\s*$/;

/** The table's rows, and a problem for any row that cannot be read. */
export function parseClaims(markdown: string): { claims: Claim[]; problems: string[] } {
  const claims: Claim[] = [];
  const problems: string[] = [];
  for (const line of markdown.split('\n')) {
    // Only rows that start with a number; the header and the rule do not.
    if (!/^\|\s*\d/.test(line)) continue;
    const m = ROW.exec(line);
    if (!m) {
      problems.push(`${CLAIMS_FILE}: cannot read the row "${line.trim()}"`);
      continue;
    }
    const [, number, issue, name, status] = m as unknown as [
      string,
      string,
      string,
      string,
      string,
    ];
    if (!/^\d{4}$/.test(number)) {
      problems.push(`${CLAIMS_FILE}: "${number}" is not a four-digit number`);
    } else if (status !== 'claimed' && status !== 'merged') {
      problems.push(`${CLAIMS_FILE}: ${number} has status "${status}", not claimed or merged`);
    } else {
      claims.push({ number, issue: issue.trim(), name: name.trim(), status });
    }
  }
  return { claims, problems };
}

/**
 * Every way the table and the migration files disagree. `files` are the names
 * in supabase/migrations (anything that is not `NNNN_name.sql` is ignored).
 */
export function checkClaims(claims: Claim[], files: string[]): string[] {
  const problems: string[] = [];

  const byNumber = new Map<string, Claim[]>();
  for (const c of claims) byNumber.set(c.number, [...(byNumber.get(c.number) ?? []), c]);
  for (const [number, rows] of byNumber) {
    if (rows.length > 1) {
      const who = rows.map((r) => r.issue || 'no issue').join(' and ');
      problems.push(`${CLAIMS_FILE}: ${number} has ${rows.length} rows (${who})`);
    }
  }

  const byFile = new Map<string, string[]>();
  for (const f of files) {
    const m = /^(\d{4})_.+\.sql$/.exec(f);
    if (m) byFile.set(m[1]!, [...(byFile.get(m[1]!) ?? []), f]);
  }
  for (const [number, names] of byFile) {
    if (names.length > 1) problems.push(`${number} is used by ${names.join(' and ')}`);
    const row = byNumber.get(number)?.[0];
    if (!row) {
      problems.push(`${names.join(', ')} has no row in ${CLAIMS_FILE}`);
    } else if (row.status !== 'merged') {
      problems.push(
        `${names.join(', ')} exists but ${number} is still "claimed" in ${CLAIMS_FILE}`,
      );
    }
  }
  for (const c of claims) {
    if (c.status === 'merged' && !byFile.has(c.number)) {
      problems.push(
        `${CLAIMS_FILE}: ${c.number} says merged but has no file in supabase/migrations`,
      );
    }
  }
  return problems;
}
