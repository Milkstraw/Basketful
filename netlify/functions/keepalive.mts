import type { Config } from '@netlify/functions';
import { reportError } from './lib/report';

// P0-11: Supabase pauses a free project after 7 days without API activity
// (spec 2). One trivial select every 3 days keeps it awake. Runs only on
// published deploys; invoke by hand with `netlify functions:invoke keepalive`.
export default async () => {
  const url = Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    reportError(new Error('keepalive: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set'));
    return;
  }
  const res = await fetch(`${url}/rest/v1/households?select=id&limit=1`, {
    headers: { apikey: key, authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(8000),
  });
  console.log(`keepalive: ${res.status} from ${new URL(url).host}`);
  if (!res.ok) reportError(new Error(`keepalive: ${res.status} ${await res.text()}`));
};

// 09:00 UTC every third day of the month (01:00 / 02:00 Pacific).
export const config: Config = { schedule: '0 9 */3 * *' };
