// #146: whether a user's household may start another import this month.
// The database holds the save to the same limit; this answers first so a free
// household that has used its imports is told before any page is fetched.
import { createClient } from '@supabase/supabase-js';
import { normalizeSourceUrl } from '../../../src/lib/urls';
import { reportError } from './report';

/**
 * True when the user's household may start another import. A link already in
 * its library is a re-import, which is not an import, so it is always let
 * through.
 */
export type ImportAllowed = (userId: string, url: string | null) => Promise<boolean>;

interface PlanRow {
  plan: string;
  limits: { imports: number };
  usage: { imports: number };
}

/** The import limit only binds a free household. */
export const hasImportsLeft = (p: PlanRow): boolean =>
  p.plan !== 'free' || p.usage.imports < p.limits.imports;

/**
 * Called after supabaseUserLookup has checked the environment. Fails open on a
 * lookup error (reported): the save is still held to the limit.
 */
export function supabaseImportAllowance(event: string): ImportAllowed {
  const admin = createClient(
    Netlify.env.get('SUPABASE_URL')!,
    Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  return async (userId, url) => {
    const member = await admin
      .from('household_members')
      .select('household_id')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();
    if (member.error || !member.data) {
      if (member.error) reportError(member.error, { event, outcome: 'plan_lookup_failed' });
      return true;
    }
    const { data, error } = await admin.rpc('household_plan', {
      p_household_id: member.data.household_id,
    });
    if (error || !data) {
      if (error) reportError(error, { event, outcome: 'plan_lookup_failed' });
      return true;
    }
    if (hasImportsLeft(data as PlanRow)) return true;
    const normalized = url ? normalizeSourceUrl(url) : null;
    if (!normalized) return false;
    const existing = await admin
      .from('recipes')
      .select('id')
      .eq('household_id', member.data.household_id)
      .eq('source_url_normalized', normalized)
      .limit(1);
    if (existing.error) {
      reportError(existing.error, { event, outcome: 'plan_lookup_failed' });
      return true;
    }
    return existing.data.length > 0;
  };
}
