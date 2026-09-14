/// <reference types="@netlify/functions" />
// P0-12 / P0-12a error reporting for Netlify functions. Everything is written
// as one JSON object per line, which is what Netlify's function log stores and
// what makes a field greppable later. No Sentry here: @sentry/node is optional
// in spec section 2, and a household of two generates few enough function
// errors that the log view is enough without paying the cold-start cost.
//
// The pure helpers mirror src/lib/report.ts. The two trees bundle separately,
// so they keep their own copy rather than importing across.

export const RELEASE =
  (typeof Netlify === 'undefined' ? process.env.COMMIT_REF : Netlify.env.get('COMMIT_REF')) ??
  'dev';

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
 * Strip secrets out of anything bound for a log. Returns a new value: nothing
 * past MAX_DEPTH is kept, so cycles terminate and the output is always safe to
 * JSON.stringify. The service-role key must never reach a log line.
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
    const name = typeof error.name === 'string' ? error.name : 'Error';
    const message =
      typeof error.message === 'string' ? error.message : JSON.stringify(redact(error));
    return { name, message: redactString(message) };
  }
  return { name: 'Error', message: String(error) };
}

/** One JSON object per line: greppable in Netlify's log view. */
export function formatLogLine(
  level: LogLevel,
  release: string,
  time: string,
  fields: Record<string, unknown>,
): string {
  return JSON.stringify({ level, release, time, ...(redact(fields) as Record<string, unknown>) });
}

function write(level: LogLevel, fields: Record<string, unknown>): void {
  const line = formatLogLine(level, RELEASE, new Date().toISOString(), fields);
  if (level === 'error') console.error(line);
  else console.log(line);
}

export function reportError(error: unknown, context?: Record<string, unknown>): void {
  write('error', { error: serializeError(error), ...context });
}

/**
 * The canonical log line: one line per invocation carrying everything known
 * about it, rather than several lines to stitch together by eye.
 */
export function logEvent(event: string, fields: Record<string, unknown> = {}): void {
  write('info', { event, ...fields });
}
