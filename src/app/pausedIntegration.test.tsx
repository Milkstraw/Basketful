// The paused screen has to beat AuthGate, which rethrows a failed household
// query into the ErrorBoundary (features/auth/AuthGate.tsx). The boundary sits
// above the gate, so if the throw won the race the user would get the generic
// "Something broke" instead of the screen that names the cause.
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, QueryCache, useQuery } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DatabaseGate } from './DatabaseGate';
import { ErrorBoundary } from './ErrorBoundary';
import { noteError, resetDbStatus } from './dbStatus';

vi.mock('@/lib/report', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/report')>()),
  reportError: vi.fn(),
}));

beforeEach(() => resetDbStatus());
afterEach(() => resetDbStatus());

const PAUSED = { message: 'Project is paused' };

/** What AuthGate does with a failed household query. */
function Rethrower() {
  const query = useQuery({
    queryKey: ['household'],
    queryFn: () => Promise.reject(PAUSED),
    retry: false,
  });
  if (query.isPending) return <p>loading</p>;
  if (query.isError) throw query.error;
  return <p>the app</p>;
}

test('a paused project shows the paused screen, not the error boundary', async () => {
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: (error) => noteError(error) }),
  });
  render(
    <ErrorBoundary>
      <DatabaseGate>
        <QueryClientProvider client={queryClient}>
          <Rethrower />
        </QueryClientProvider>
      </DatabaseGate>
    </ErrorBoundary>,
  );

  await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  expect(screen.getByRole('alert').textContent).toContain('Database paused');
  expect(screen.queryByText(/Something/)).toBeNull();
});

test('the boundary itself shows the paused screen when the gate never sees the error', () => {
  // Belt and braces for the case above: a paused error that reaches the
  // boundary without passing through the query cache still lands on the screen
  // that names the cause.
  function Throws(): never {
    throw PAUSED;
  }
  render(
    <ErrorBoundary>
      <Throws />
    </ErrorBoundary>,
  );
  expect(screen.getByRole('alert').textContent).toContain('Database paused');
  expect(screen.queryByText(/Something/)).toBeNull();
});

test('an ordinary thrown error still gets the generic boundary', () => {
  function Throws(): never {
    throw new Error('boom');
  }
  render(
    <ErrorBoundary>
      <Throws />
    </ErrorBoundary>,
  );
  expect(screen.getByText(/Something/)).toBeTruthy();
});
