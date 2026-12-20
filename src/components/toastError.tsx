// #115: every failure shown as a toast goes through here, so it shows its code
// under the message. With the error, it is also reported under the same code,
// and a tap on the code copies what the error said along with it.
import { toast } from 'sonner';
import { ErrorCode } from '@/components/ErrorCode';
import type { ErrorCode as Code } from '@/lib/errorCodes';
import { reportError } from '@/lib/report';

export function toastError(
  code: Code,
  message: string,
  error?: unknown,
  context?: Record<string, unknown>,
): void {
  if (error !== undefined) reportError(error, { ...context, code });
  toast.error(message, { description: <ErrorCode code={code} cause={error} /> });
}
