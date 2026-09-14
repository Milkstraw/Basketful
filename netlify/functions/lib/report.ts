/// <reference types="@netlify/functions" />
// P0-12 error reporting for functions. ponytail: console fallback; swap for
// @sentry/node captureException when a DSN exists. Netlify keeps these logs.
export const RELEASE = Netlify.env.get('COMMIT_REF') ?? 'dev';

export function reportError(error: unknown, context?: Record<string, unknown>) {
  console.error(`[basketful ${RELEASE}]`, error, context ?? '');
}
