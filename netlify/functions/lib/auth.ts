// JWT checks shared by the functions a signed-in user calls (spec 4.4, 4.4a).
import { createClient } from '@supabase/supabase-js';
import { reportError } from './report';

/** Resolves to the user id for a valid JWT, or null. */
export type GetUserId = (jwt: string) => Promise<string | null>;

/**
 * getUser on the service-role client verifies the token with the auth server,
 * so legacy and asymmetric signing keys both work and no JWT secret is configured.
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
  return async (jwt) => (await admin.auth.getUser(jwt)).data.user?.id ?? null;
}

/** The caller's user id from `Authorization: Bearer <jwt>`, or null. */
export async function requestUserId(req: Request, getUserId: GetUserId): Promise<string | null> {
  const jwt = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  return jwt ? getUserId(jwt) : null;
}
