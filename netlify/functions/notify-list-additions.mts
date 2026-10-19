import type { Config } from '@netlify/functions';
import webpush from 'web-push';
import {
  planListEvents,
  planNotifications,
  type Notification,
  type PendingEvent,
  type PendingItem,
  type PushTarget,
} from './lib/listNotifications';
import { logEvent, reportError } from './lib/report';

// #71: every 5 minutes, tell the household when someone has quick-added to a
// store's list. Reads the pending rows through a service-role RPC, lets the
// pure planner decide (5 quiet minutes, 2-hour expiry), sends with web-push,
// prunes dead devices, and marks what it dealt with. Runs only on published
// deploys; invoke by hand with `netlify functions:invoke notify-list-additions`.
// #130: the same run also announces a finished list and this week's list.
// Spec: docs/specs/71-list-push-notifications.md, 130-list-milestone-notifications.md.

interface SendResult {
  delivered: boolean;
  sent: number;
  gone: string[];
  failed: number;
}

async function sendGroup(group: Notification): Promise<SendResult> {
  const payload = JSON.stringify({ title: group.title, url: group.url });
  const results = await Promise.allSettled(
    group.subscriptions.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
        // An hour on the push service covers a phone that is off; after that
        // the news is stale.
        { TTL: 3600, timeout: 8000 },
      ),
    ),
  );
  const result: SendResult = { delivered: false, sent: 0, gone: [], failed: 0 };
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      result.delivered = true;
      result.sent++;
      return;
    }
    const status = (r.reason as { statusCode?: number }).statusCode;
    // The device unsubscribed, or its endpoint rotated: the row is dead.
    if (status === 404 || status === 410) result.gone.push(group.subscriptions[i]!.endpoint);
    else result.failed++;
  });
  return result;
}

export default async () => {
  const startedAt = Date.now();
  const url = Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const publicKey = Netlify.env.get('VITE_VAPID_PUBLIC_KEY');
  const privateKey = Netlify.env.get('VAPID_PRIVATE_KEY');
  const subject = Netlify.env.get('VAPID_SUBJECT');
  if (!url || !key || !publicKey || !privateKey || !subject) {
    logEvent('notify_list_additions', {
      outcome: 'misconfigured',
      duration_ms: Date.now() - startedAt,
    });
    reportError(new Error('notify-list-additions: a Supabase or VAPID variable is not set'), {
      event: 'notify_list_additions',
      outcome: 'misconfigured',
    });
    return;
  }
  const headers = {
    apikey: key,
    authorization: `Bearer ${key}`,
    'content-type': 'application/json',
  };
  const stats = { groups: 0, events: 0, sent: 0, pruned: 0, expired: 0, events_expired: 0 };
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    const res = await fetch(`${url}/rest/v1/rpc/list_pending_list_additions`, {
      method: 'POST',
      headers,
      body: '{}',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`list_pending_list_additions: ${res.status} ${await res.text()}`);
    const input = (await res.json()) as {
      items: PendingItem[];
      events?: PendingEvent[];
      subscriptions: PushTarget[];
    };
    const now = new Date();
    const plan = planNotifications(input, now);
    const eventPlan = planListEvents(
      { events: input.events ?? [], subscriptions: input.subscriptions },
      now,
    );
    stats.groups = plan.send.length;
    stats.events = eventPlan.send.length;
    stats.expired = plan.markOnly.expired.length;
    stats.events_expired = eventPlan.markOnly.expired.length;

    const toMark = [...plan.markOnly.expired, ...plan.markOnly.noRecipients];
    const eventsToMark = [...eventPlan.markOnly.expired, ...eventPlan.markOnly.noRecipients];
    const gone: string[] = [];
    let failed = 0;
    // In parallel, groups and prunes alike: each send has an 8 s timeout and
    // the function 30 s, so a slow push service must not starve the mark.
    const [itemResults, eventResults] = await Promise.all([
      Promise.all(plan.send.map(sendGroup)),
      Promise.all(eventPlan.send.map(sendGroup)),
    ]);
    const results = [...itemResults, ...eventResults];
    for (const result of results) {
      stats.sent += result.sent;
      failed += result.failed;
      gone.push(...result.gone);
    }
    // Marked after the send, by the ids the planner grouped, never by
    // reselecting: an item added meanwhile starts the next group. Two
    // overlapping runs can both send a group; a duplicate beats a
    // notification lost between a mark and a failed send.
    itemResults.forEach((result, i) => {
      if (result.delivered) toMark.push(...plan.send[i]!.itemIds);
    });
    eventResults.forEach((result, i) => {
      if (result.delivered) eventsToMark.push(eventPlan.send[i]!.eventId);
    });

    await Promise.all(
      gone.map(async (endpoint) => {
        const del = await fetch(
          `${url}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
          { method: 'DELETE', headers, signal: AbortSignal.timeout(8000) },
        );
        if (del.ok) stats.pruned++;
        else
          reportError(new Error(`prune push subscription: ${del.status}`), {
            event: 'notify_list_additions',
          });
      }),
    );

    // Both tables at once, and independently: a failed mark on one must not
    // leave the other's delivered notifications to be sent again next run.
    const mark = async (table: string, ids: string[]) => {
      if (ids.length === 0) return;
      const res = await fetch(`${url}/rest/v1/${table}?id=in.(${ids.join(',')})`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ notified_at: new Date().toISOString() }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`mark ${table}: ${res.status} ${await res.text()}`);
    };
    const marks = await Promise.allSettled([
      mark('plan_items', toMark),
      mark('list_events', eventsToMark),
    ]);
    const markFailure = marks.find((m) => m.status === 'rejected');
    if (markFailure) throw markFailure.reason;

    // Nothing delivered at all and something other than a dead device failed:
    // the push service or the keys are the problem. The next run retries.
    const allFailed = results.length > 0 && stats.sent === 0 && failed > 0;
    if (allFailed) {
      reportError(new Error(`notify-list-additions: all ${failed} sends failed`), {
        event: 'notify_list_additions',
        outcome: 'send_failed',
      });
    }
    logEvent('notify_list_additions', {
      outcome: allFailed ? 'send_failed' : 'ok',
      ...stats,
      duration_ms: Date.now() - startedAt,
    });
  } catch (error) {
    logEvent('notify_list_additions', {
      outcome: 'threw',
      ...stats,
      duration_ms: Date.now() - startedAt,
    });
    reportError(error, { event: 'notify_list_additions', outcome: 'threw' });
  }
};

export const config: Config = { schedule: '*/5 * * * *' };
