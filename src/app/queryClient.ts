import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { reportError } from '@/lib/report';
import { noteError } from './dbStatus';

// Every failed query and mutation in the app reports from here, so a feature
// never has to remember to log. TanStack still hands the error to the caller
// for whatever the UI shows (spec 12: inline banner with retry). noteError is
// the same seam used to spot a paused Supabase project, which no single
// feature could recognise on its own. A function, not a constant, so a test can
// build the app's own client.
export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        noteError(error);
        reportError(error, { scope: 'query', queryKey: query.queryKey });
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _context, mutation) => {
        noteError(error);
        reportError(error, { scope: 'mutation', mutationKey: mutation.options.mutationKey });
      },
    }),
  });
}
