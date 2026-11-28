import { expect, test, vi } from 'vitest';
import { reportError } from '@/lib/report';
import { createQueryClient } from './queryClient';

vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));

test('a failed mutation is reported under the code its meta works out (#115)', async () => {
  const failure = { code: '42501', message: 'not permitted' };
  const client = createQueryClient();
  const mutation = client.getMutationCache().build(client, {
    mutationKey: ['admin'],
    mutationFn: () => Promise.reject(failure),
    meta: {
      errorCode: (error: unknown) =>
        (error as typeof failure).code === '42501' ? 'E1801' : 'E1899',
    },
  });
  await expect(mutation.execute(undefined)).rejects.toBe(failure);
  expect(reportError).toHaveBeenCalledWith(failure, {
    scope: 'mutation',
    mutationKey: ['admin'],
    code: 'E1801',
  });
});

test('a failed load is reported under the code its meta names (#115)', async () => {
  const failure = new Error('offline');
  const client = createQueryClient();
  await expect(
    client.fetchQuery({
      queryKey: ['plan'],
      queryFn: () => Promise.reject(failure),
      retry: false,
      meta: { errorCode: 'E1501' },
    }),
  ).rejects.toBe(failure);
  expect(reportError).toHaveBeenCalledWith(failure, {
    scope: 'query',
    queryKey: ['plan'],
    code: 'E1501',
  });
});
