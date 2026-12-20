import { render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { reportError } from '@/lib/report';
import { toastError } from './toastError';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

test('the toast shows the code, and the error is reported under it', () => {
  const failure = new Error('network');
  toastError('E1603', 'Could not update that item. Try again.', failure, { action: 'skip' });

  expect(reportError).toHaveBeenCalledExactlyOnceWith(failure, { action: 'skip', code: 'E1603' });
  const [message, options] = vi.mocked(toast.error).mock.calls[0]!;
  expect(message).toBe('Could not update that item. Try again.');
  render(<>{(options as { description: ReactNode }).description}</>);
  expect(screen.getByText(/E1603/)).toBeTruthy();
});

test('with no error, it shows the code and reports nothing', () => {
  toastError('E1713', 'That file is not a Basketful export.');
  expect(reportError).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledOnce();
});
