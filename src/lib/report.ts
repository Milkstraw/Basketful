// P0-12 / P0-12a error reporting. Every error in the browser funnels through
// reportError, which writes one structured JSON line to the console and, when
// VITE_SENTRY_DSN is set, captures the exception to Sentry for grouping.
//
// The pure helpers below (isSecretKey, redact, serializeError, formatLogLine)
// are mirrored in netlify/functions/lib/report.ts. The two trees bundle
// separately, so they keep their own copy rather than importing across.

type SentryModule = typeof import('@sentry/react');
type SentryInitOptions = NonNullable<Parameters<SentryModule['init']>[0]>;
type SentryEvent = Parameters<NonNullable<SentryInitOptions['beforeSend']>>[0];

export const RELEASE = import.meta.env.VITE_APP_RELEASE || 'dev';

const DSN = import.meta.env.VITE_SENTRY_DSN ?? '';
const REDACTED = '[redacted]';
const MAX_DEPTH = 4;

/** Words that make a field a secret on their own. */
const SECRET_WORDS = new Set([
  'secret',
  'password',
  'passwd',
  'token',
  'authorization',
  'credential',
  'credentials',
  'cookie',
  'dsn',
  'jwt',
  'bearer',
  'apikey',
  'signature',
]);

/** "key" is only a secret next to one of these; queryKey and mutationKey are not. */
const KEY_QUALIFIERS = new Set([
  'api',
  'access',
  'service',
  'role',
  'private',
  'secret',
  'encryption',
  'signing',
]);

const JWT = /\beyJ[\w-]{8,}\.[\w-]+\.[\w-]+/g;

export type LogLevel = 'error' | 'warn' | 'info';

export interface SerializedError {
  name: string;
  message: string;
  stack?: string;
  cause?: unknown;
}

/** Split a field name into lowercase words, so accessToken and access_token match. */
function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

export function isSecretKey(key: string): boolean {
  const words = keyWords(key);
  if (words.some((word) => SECRET_WORDS.has(word))) return true;
  return words.includes('key') && words.some((word) => KEY_QUALIFIERS.has(word));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === Object.prototype || proto === null;
}

function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    let changed = false;
    for (const name of [...url.searchParams.keys()]) {
      if (!isSecretKey(name)) continue;
      url.searchParams.set(name, REDACTED);
      changed = true;
    }
    return changed ? url.toString() : value;
  } catch {
    return value;
  }
}

function redactString(value: string): string {
  const withoutTokens = value.replace(JWT, REDACTED);
  return /^https?:\/\//i.test(withoutTokens) ? redactUrl(withoutTokens) : withoutTokens;
}

/**
 * Strip secrets out of anything bound for a log or a third party. Returns a new
 * value: nothing past MAX_DEPTH is kept, so cycles terminate and the output is
 * always safe to JSON.stringify.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[truncated]';
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function') return '[function]';
  if (value instanceof Error) return serializeError(value);
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      out[key] = isSecretKey(key) ? REDACTED : redact(nested, depth + 1);
    }
    return out;
  }
  if (typeof value === 'object' && value !== null) return String(value);
  return value;
}

/** Turn anything that was thrown into a plain, redacted, loggable shape. */
export function serializeError(error: unknown): SerializedError {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: redactString(error.message),
      ...(error.stack ? { stack: redactString(error.stack) } : {}),
      ...(error.cause === undefined ? {} : { cause: redact(error.cause, MAX_DEPTH - 1) }),
    };
  }
  if (typeof error === 'string') return { name: 'Error', message: redactString(error) };
  if (isPlainObject(error)) {
    // Supabase returns plain objects (PostgrestError, AuthError), not Error instances.
    const name = typeof error.name === 'string' ? error.name : 'Error';
    const message =
      typeof error.message === 'string' ? error.message : JSON.stringify(redact(error));
    return { name, message: redactString(message) };
  }
  return { name: 'Error', message: String(error) };
}

/** One JSON object per line: greppable in the console and in Netlify's log view. */
export function formatLogLine(
  level: LogLevel,
  release: string,
  time: string,
  fields: Record<string, unknown>,
): string {
  return JSON.stringify({ level, release, time, ...(redact(fields) as Record<string, unknown>) });
}

let sentry: SentryModule | null = null;
const pending: Array<[unknown, Record<string, unknown> | undefined]> = [];
const PENDING_MAX = 20;

function captureToSentry(error: unknown, context?: Record<string, unknown>): void {
  if (!context) return void sentry?.captureException(error);
  const code = typeof context.code === 'string' ? context.code : undefined;
  sentry?.captureException(error, {
    extra: redact(context) as Record<string, unknown>,
    // #115: the code someone reads off their screen is how their report is found.
    ...(code ? { tags: { code } } : {}),
  });
}

/**
 * The one seam every error goes through. `context` should say where the error
 * came from (`scope`) plus whatever identifies the operation.
 */
export function reportError(error: unknown, context?: Record<string, unknown>): void {
  const fields: Record<string, unknown> = { error: serializeError(error), ...context };
  console.error(formatLogLine('error', RELEASE, new Date().toISOString(), fields));
  // #146: a plan limit (BF402) is the household's own; the screen says why.
  if (!DSN || (error as { code?: unknown } | null)?.code === 'BF402') return;
  if (sentry) {
    captureToSentry(error, context);
  } else if (pending.length < PENDING_MAX) {
    pending.push([error, context]);
  }
}

function onWindowError(event: ErrorEvent): void {
  reportError(event.error ?? event.message, { scope: 'window.error' });
}

function onUnhandledRejection(event: PromiseRejectionEvent): void {
  reportError(event.reason, { scope: 'unhandledrejection' });
}

function redactEvent(event: SentryEvent): SentryEvent {
  if (event.extra) event.extra = redact(event.extra) as typeof event.extra;
  if (event.request) {
    delete event.request.cookies;
    if (event.request.headers) {
      event.request.headers = redact(event.request.headers) as typeof event.request.headers;
    }
  }
  return event;
}

async function loadSentry(): Promise<void> {
  try {
    const mod = await import('@sentry/react');
    mod.init({
      dsn: DSN,
      release: RELEASE,
      environment: import.meta.env.DEV ? 'development' : 'production',
      // No tracing or session replay: two users never approach the free tier,
      // and neither answers a question the stack trace does not (spec 8 phase 0).
      // Sentry 11 replaced sendDefaultPii with dataCollection, which collects
      // by default; these keep what v10's sendDefaultPii: false left out.
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
      beforeSend: redactEvent,
    });
    sentry = mod;
    // Sentry installs its own window handlers; drop ours so nothing reports twice.
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
    for (const [error, context] of pending.splice(0)) captureToSentry(error, context);
  } catch (error) {
    const fields = { scope: 'sentry.load', error: serializeError(error) };
    console.error(formatLogLine('error', RELEASE, new Date().toISOString(), fields));
  }
}

/** Called once from main.tsx, before the app renders. */
export function initReporting(): void {
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  if (DSN) void loadSentry();
}
