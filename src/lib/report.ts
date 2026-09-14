// P0-12 error reporting. ponytail: console fallback per spec 8 phase 0; when a
// Sentry DSN exists, add @sentry/react and make reportError call
// Sentry.captureException with { release: RELEASE }.
export const RELEASE = import.meta.env.VITE_APP_RELEASE || 'dev';

export function reportError(error: unknown, context?: Record<string, unknown>) {
  console.error(`[basketful ${RELEASE}]`, error, context ?? '');
}

export function installGlobalErrorReporting() {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}
