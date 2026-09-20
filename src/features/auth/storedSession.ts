// supabase-js persists the session under `sb-<project-ref>-auth-token` in
// localStorage. Two questions are asked of it and nothing else: whether a
// session is still there (P6-01's report says so as a boolean, never the token
// itself) and, when `getSession()` cannot answer, what to render from (P6-02).
import type { Session } from '@supabase/supabase-js';

const AUTH_TOKEN_KEY = /^sb-.+-auth-token$/;
// Newer supabase-js writes `base64-<base64url of the JSON>`; older writes JSON.
const BASE64_PREFIX = 'base64-';

function readRaw(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !AUTH_TOKEN_KEY.test(key)) continue;
      const value = localStorage.getItem(key);
      if (value) return value;
    }
  } catch {
    // Private mode, or storage blocked by policy: both throw on access, and
    // "cannot tell" is the same answer as "nothing there" for both callers.
  }
  return null;
}

/** Whether a session is still in storage. Never the token value. */
export function hasStoredToken(): boolean {
  return readRaw() !== null;
}

function decodeBase64Url(value: string): string {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/**
 * The persisted session, for a cold start whose `getSession()` rejected. An
 * absent, empty or corrupt entry is `null`, which the gate treats as a genuine
 * signed-out state rather than a lost one.
 */
export function readStoredSession(): Session | null {
  const raw = readRaw();
  if (!raw) return null;
  try {
    const json = raw.startsWith(BASE64_PREFIX)
      ? decodeBase64Url(raw.slice(BASE64_PREFIX.length))
      : raw;
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as Record<string, unknown>;
    // Very old entries wrap the session in `currentSession`.
    const candidate = (record.currentSession ?? record) as Record<string, unknown>;
    if (typeof candidate.access_token !== 'string' || !candidate.user) return null;
    return candidate as unknown as Session;
  } catch {
    return null;
  }
}
