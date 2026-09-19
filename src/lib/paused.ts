// Supabase pauses a free project after 7 days without API activity (spec 2,
// and `netlify/functions/keepalive.mts`, which exists to prevent exactly
// this). A paused project does not come back on its own — someone has to
// restore it in the dashboard — and the keepalive cannot wake one, it only
// keeps a live one awake.
//
// Until it is restored every request fails, and the app either shows a
// generic "could not be loaded" banner or, via AuthGate's `throw`, the error
// boundary. Neither says what is wrong or who can fix it, which is a bad
// place to start from when the cause is a dashboard button.
//
// The match is deliberately loose. The gateway answers a paused project with
// status 540, but postgrest-js keeps `status` on the response rather than on
// the error it throws (see `isNetworkError` in features/plans/shopApi.ts for
// the same wrinkle), so the message text is the more dependable of the two
// signals. Anything that does not match falls through to the normal error
// path, which is the safe direction to be wrong in: this screen replaces the
// whole app, so it must not fire on an ordinary failure.
const PAUSED_STATUS = 540;

/** The phrases the gateway uses for a project that is not running. */
const PAUSED_PHRASES = ['project is paused', 'project is inactive'];

export function isProjectPaused(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const fields = error as Record<string, unknown>;
  if (fields.status === PAUSED_STATUS || fields.code === String(PAUSED_STATUS)) return true;
  const text = [fields.message, fields.details, fields.hint, fields.error_description]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
  return PAUSED_PHRASES.some((phrase) => text.includes(phrase));
}
