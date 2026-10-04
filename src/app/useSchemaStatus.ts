// #87: is the database behind the code? Asked once per session, after sign-in
// (schema_info is readable by `authenticated`, not `anon`). Spec:
// docs/specs/87-schema-version-check.md.
//
// A database that answers and cannot say its version (no table, no row, no
// permission) is behind: the migration that adds the table has not run. A
// request that got no answer says nothing about the database, so it reads as
// "unknown": no banner, no report, asked again when the app is next in view.
import { useQuery } from '@tanstack/react-query';
import { isBehind } from '@/lib/migrations/schemaVersion';
import { isProjectPaused } from '@/lib/paused';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';

export type SchemaStatus = 'checking' | 'ok' | 'behind' | 'unknown';
type Answer = Exclude<SchemaStatus, 'checking'>;

async function check(expected: number): Promise<Answer> {
  let database: number | null;
  try {
    const { data, error } = await supabase
      .from('schema_info')
      .select('schema_version')
      .maybeSingle();
    // A paused project is DatabaseGate's to explain, not this banner's.
    if (error && isProjectPaused(error)) throw error;
    // An error with a code came from the server (PGRST205: no such table,
    // 42501: no permission). One without never reached it.
    if (error && !error.code) return 'unknown';
    database = error ? null : (data?.schema_version ?? null);
  } catch (error) {
    if (isProjectPaused(error)) throw error;
    return 'unknown';
  }

  if (!isBehind(expected, database)) return 'ok';
  const reported =
    database === null
      ? 'it has no schema_info, so migration 0032 has not been applied'
      : `it reports ${database}`;
  reportError(
    new Error(`The database is behind the app: the build expects ${expected}, ${reported}.`),
    {
      scope: 'schema-version',
      expected,
      database,
    },
  );
  return 'behind';
}

export function useSchemaStatus(expected: number = __SCHEMA_VERSION__): SchemaStatus {
  const query = useQuery({
    queryKey: ['schema-version', expected],
    queryFn: () => check(expected),
    retry: false,
    // Once per session when it answered; again, on focus or reconnect, when it
    // did not. The query is the session's memory, so the report happens once.
    staleTime: (q) => (q.state.data === 'unknown' ? 0 : Infinity),
  });
  return query.data ?? (query.isError ? 'unknown' : 'checking');
}
