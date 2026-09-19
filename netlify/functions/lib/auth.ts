// JWT checks shared by the functions a signed-in user calls (spec 4.4, 4.4a).
import { createClient } from '@supabase/supabase-js';
import { logEvent, reportError } from './report';

/** Why a caller was turned away. The client maps each to its own message. */
export type AuthFailure = 'no_session' | 'no_household';

export type AuthResult = { userId: string } | { failure: AuthFailure };

/** Resolves to the user id for a valid JWT from a household member. */
export type Authenticate = (jwt: string) => Promise<AuthResult>;

/**
 * The `role` claim of a legacy `eyJ…` API key, or null for a new-style
 * `sb_secret_…` key (opaque, nothing to read) and for anything unparseable.
 * Pure: `supabaseUserLookup` uses it to refuse the anon key, which is the
 * easiest wrong value to paste and the hardest failure to read, because every
 * request then looks like an ordinary signed-out one.
 */
export function apiKeyRole(key: string): string | null {
  if (key.startsWith('sb_')) return null;
  const payload = key.split('.')[1];
  if (!payload) return null;
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const role = (claims as { role?: unknown }).role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/**
 * getUser on the service-role client verifies the token with the auth server,
 * so legacy and asymmetric signing keys both work and no JWT secret is configured.
 * Sign-ups are open (spec 5), so a valid token is not enough: an account
 * without a household (pending approval, or not set up) is refused, but as
 * `no_household` rather than as a signed-out caller.
 * Null when the environment is missing or wrong (reported).
 */
export function supabaseUserLookup(event: string): Authenticate | null {
  const url = Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    reportError(new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set'), {
      event,
      outcome: 'misconfigured',
    });
    return null;
  }
  const role = apiKeyRole(key);
  if (role && role !== 'service_role') {
    // The membership read below runs under RLS with the wrong key, comes back
    // empty, and every caller looks signed out. Refuse at the door instead.
    reportError(new Error(`SUPABASE_SERVICE_ROLE_KEY is a "${role}" key, not service_role`), {
      event,
      outcome: 'misconfigured',
    });
    return null;
  }
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return async (jwt) => {
    const userId = (await admin.auth.getUser(jwt)).data.user?.id;
    if (!userId) return { failure: 'no_session' };
    const { data, error } = await admin
      .from('household_members')
      .select('user_id')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();
    // Callers check the user before their try block, so a throw here would
    // skip reporting. Fail closed like a getUser error does, but on the record.
    if (error) {
      reportError(error, { event, outcome: 'membership_lookup_failed' });
      return { failure: 'no_household' };
    }
    return data ? { userId } : { failure: 'no_household' };
  };
}

/** The caller's identity from `Authorization: Bearer <jwt>`. */
export async function authenticateRequest(
  req: Request,
  authenticate: Authenticate,
): Promise<AuthResult> {
  const jwt = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  return jwt ? authenticate(jwt) : { failure: 'no_session' };
}

/**
 * The 401 every function answers with, on the record. Without this line the
 * refusal is invisible: the log has nothing between the request arriving and
 * the browser showing "sign in again", whatever the real reason was.
 */
export function unauthorized(event: string, failure: AuthFailure): Response {
  logEvent(event, { outcome: failure });
  return Response.json({ error: failure }, { status: 401 });
}
