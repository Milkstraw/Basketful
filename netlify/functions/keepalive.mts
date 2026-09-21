import type { Config } from '@netlify/functions';
import { logEvent, reportError } from './lib/report';

// P0-11: Supabase pauses a free project after 7 days without API activity
// (spec 2). One trivial select every 3 days keeps it awake. Runs only on
// published deploys; invoke by hand with `netlify functions:invoke keepalive`.
export default async () => {
  const startedAt = Date.now();
  const url = Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    reportError(new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set'), {
      event: 'keepalive',
      outcome: 'misconfigured',
    });
    return;
  }
  try {
    const res = await fetch(`${url}/rest/v1/households?select=id&limit=1`, {
      headers: { apikey: key, authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    });
    // P7-06: the /admin panel's "when did this last run" line. Success path
    // only - a failed check must leave the old timestamp alone, or a broken
    // keep-alive would keep reporting itself healthy. Before logEvent, so one
    // run still produces one log line.
    if (res.ok) {
      // A heartbeat that fails must not be reported as a check that failed:
      // the project is awake either way, and the panel going stale is the
      // correct failure direction because it reads there as a warning. So this
      // catches its own error instead of falling into the catch below.
      const beat = await fetch(`${url}/rest/v1/system_heartbeat`, {
        method: 'POST',
        headers: {
          apikey: key,
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({ name: 'keepalive', last_run_at: new Date().toISOString() }),
        signal: AbortSignal.timeout(8000),
      }).catch((error: unknown) => {
        reportError(error, { event: 'keepalive', outcome: 'heartbeat_threw' });
        return null;
      });
      if (beat && !beat.ok) {
        reportError(new Error(`keepalive heartbeat: ${beat.status}`), {
          event: 'keepalive',
          outcome: 'heartbeat_failed',
          status: beat.status,
        });
      }
    }
    // One canonical line per invocation: the whole run reads as a single row.
    logEvent('keepalive', {
      outcome: res.ok ? 'ok' : 'failed',
      status: res.status,
      host: new URL(url).host,
      duration_ms: Date.now() - startedAt,
    });
    if (!res.ok) {
      reportError(new Error(`keepalive: ${res.status} ${await res.text()}`), {
        event: 'keepalive',
        status: res.status,
      });
    }
  } catch (error) {
    // The 8s timeout aborts by throwing; without this the run fails silently.
    reportError(error, {
      event: 'keepalive',
      outcome: 'threw',
      host: new URL(url).host,
      duration_ms: Date.now() - startedAt,
    });
  }
};

// 09:00 UTC every third day of the month (01:00 / 02:00 Pacific).
export const config: Config = { schedule: '0 9 */3 * *' };
