// JWT checks shared by the functions a signed-in user calls (spec 4.4, 4.4a).
import { createClient } from '@supabase/supabase-js';
import { reportError } from './report';

/** Resolves to the user id for a valid JWT from a household member, or null. */
export type GetUserId = (jwt: string) => Promise<string | null>;

/**
 * getUser on the service-role client verifies the token with the auth server,
 * so legacy and asymmetric signing keys both work and no JWT secret is configured.
 * Sign-ups are open (spec 5), so a valid token is not enough: an account
 * without a household (pending approval, or not set up) is treated as
 * signed out and cannot use the server-side fetchers.
 * Null when the environment is missing its Supabase settings (reported).
 */
export function supabaseUserLookup(event: string): GetUserId | null {
  const url = Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    reportError(new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set'), {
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
    if (!userId) return null;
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
      return null;
    }
    return data ? userId : null;
  };
}

/** The caller's user id from `Authorization: Bearer <jwt>`, or null. */
export async function requestUserId(req: Request, getUserId: GetUserId): Promise<string | null> {
  const jwt = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  return jwt ? getUserId(jwt) : null;
}
