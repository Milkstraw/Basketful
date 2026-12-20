// #87: is the database behind the code? Asked once per session, after sign-in
// (schema_info is readable by `authenticated`, not `anon`). Spec:
// docs/specs/87-schema-version-check.md.
//
// A database that answers and cannot say its version (no table, no row, no
// permission) is behind: the migration that adds the table has not run. Any
// other failure (no answer, a restart, an expired session, a timeout) says
// nothing about the migrations, so it reads as "unknown": no banner, no
// report. Both "behind" and "unknown" are asked again when the app is next in
// view, so the banner clears once the owner has applied the migration.
import { useQuery } from '@tanstack/react-query';
import { isBehind } from '@/lib/migrations/schemaVersion';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';

export type SchemaStatus = 'checking' | 'ok' | 'behind' | 'unknown';
type Answer = Exclude<SchemaStatus, 'checking'>;

// What PostgREST and Postgres say when the table is not there (PGRST205,
// 42P01) or not readable (42501). Every other code is a failure of something
// else, and must not be taken for a missing migration.
const MISSING_OR_UNREADABLE = new Set(['PGRST205', '42P01', '42501']);

// Reported once per distinct gap per page load, however often it is asked again.
const reported = new Set<string>();

/** Tests only. */
export function resetSchemaReports(): void {
  reported.clear();
}

async function check(expected: number): Promise<Answer> {
  let database: number | null;
  try {
    const { data, error } = await supabase
      .from('schema_info')
      .select('schema_version')
      .maybeSingle();
    // A paused project lands here too (its code is 540): DatabaseGate explains
    // that, from the queries that fail around this one.
    if (error && !MISSING_OR_UNREADABLE.has(error.code)) return 'unknown';
    database = error ? null : (data?.schema_version ?? null);
  } catch {
    return 'unknown';
  }

  if (!isBehind(expected, database)) return 'ok';
  const key = `${expected}/${database}`;
  if (!reported.has(key)) {
    reported.add(key);
    const says =
      database === null
        ? 'it has no schema_info, so migration 0032 has not been applied'
        : `it reports ${database}`;
    reportError(
      new Error(`The database is behind the app: the build expects ${expected}, ${says}.`),
      { scope: 'schema-version', expected, database, code: 'E1004' },
    );
  }
  return 'behind';
}

export function useSchemaStatus(expected: number = __SCHEMA_VERSION__): SchemaStatus {
  const query = useQuery({
    queryKey: ['schema-version', expected],
    queryFn: () => check(expected),
    retry: false,
    // Settled once the database is current. Until then it is asked again on
    // focus and reconnect: the owner applies a migration in another tab and
    // comes back, and the banner should go without a reload.
    staleTime: (q) => (q.state.data === 'ok' ? Infinity : 0),
  });
  return query.data ?? (query.isError ? 'unknown' : 'checking');
}
