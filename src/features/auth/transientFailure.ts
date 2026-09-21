// Which failed query AuthGate is allowed to sit on, and which one it must let
// through to the error boundary.
//
// Rendering from a stored session (P6-02) means the household query can come
// back against a token the server has stopped accepting, or against no radio
// at all. Neither is a fault worth a crash screen mid-aisle, so both become
// the reconnecting state. A real 500, a broken policy, anything else - those
// are faults, and they still throw.
import { isProjectPaused } from '@/lib/paused';

// postgrest-js reports a fetch that never reached the server as status 0 (the
// same wrinkle noted in features/plans/shopApi.ts), and PGRST301 is PostgREST's
// code for an expired JWT.
const TRANSIENT_STATUS = new Set([0, 401, 408, 429, 502, 503, 504]);
const TRANSIENT_CODES = new Set(['PGRST301', '401']);
const TRANSIENT_TEXT =
  /failed to fetch|networkerror|network request failed|load failed|jwt expired|jwt is expired/;

export function isTransientFailure(error: unknown): boolean {
  // A paused project has its own screen, which is more specific and more
  // actionable. It must keep winning, so it is never "transient" here.
  if (isProjectPaused(error)) return false;
  if (!error || typeof error !== 'object') return false;
  const fields = error as Record<string, unknown>;
  if (typeof fields.status === 'number' && TRANSIENT_STATUS.has(fields.status)) return true;
  if (typeof fields.code === 'string' && TRANSIENT_CODES.has(fields.code)) return true;
  const text = [fields.message, fields.details]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
  return TRANSIENT_TEXT.test(text);
}
