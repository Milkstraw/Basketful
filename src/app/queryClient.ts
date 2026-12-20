import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { reportError } from '@/lib/report';
import { noteError } from './dbStatus';

// Every failed query and mutation in the app reports from here, so a feature
// never has to remember to log. TanStack still hands the error to the caller
// for whatever the UI shows (spec 12: inline banner with retry). noteError is
// the same seam used to spot a paused Supabase project, which no single
// feature could recognise on its own. A function, not a constant, so a test can
// build the app's own client.

/**
 * A query's or mutation's `meta.errorCode` (#115) is the code its failure
 * shows, or a function from the error to it, so the report carries it too. Its `meta.reportError`, when it has one, picks the
 * errors worth a report. The rest are the person's own, such as a locked PDF
 * (#102): the screen says why, and there is nothing for anyone to fix.
 */
export type ReportErrorFilter = (error: unknown) => boolean;

function errorCodeOf(meta: Record<string, unknown> | undefined, error: unknown): unknown {
  const errorCode = meta?.errorCode;
  return typeof errorCode === 'function'
    ? (errorCode as (error: unknown) => string)(error)
    : errorCode;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        noteError(error);
        reportError(error, {
          scope: 'query',
          queryKey: query.queryKey,
          code: errorCodeOf(query.meta, error),
        });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        noteError(error);
        const worthReporting = mutation.meta?.reportError as ReportErrorFilter | undefined;
        if (worthReporting && !worthReporting(error)) return;
        reportError(error, {
          scope: 'mutation',
          mutationKey: mutation.options.mutationKey,
          code: errorCodeOf(mutation.meta, error),
        });
      },
    }),
  });
}
