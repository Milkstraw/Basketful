// @vitest-environment node
// #71: the notifier's wiring around the pure planner: what it sends, prunes
// and marks, and the one log line per run. web-push and fetch are stubbed.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const env: Record<string, string | undefined> = {};
vi.stubGlobal('Netlify', { env: { get: (name: string) => env[name] } });

const push = vi.hoisted(() => ({ send: vi.fn(), setVapidDetails: vi.fn() }));
vi.mock('web-push', () => ({
  default: { sendNotification: push.send, setVapidDetails: push.setVapidDetails },
}));
const report = vi.hoisted(() => ({ logEvent: vi.fn(), reportError: vi.fn() }));
vi.mock('../functions/lib/report', () => report);

interface Call {
  url: string;
  method: string;
  body?: string;
}
let calls: Call[];
let pending: unknown;

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const item = (id: string, minutesAgo = 15) => ({
  id,
  plan_id: 'p1',
  week_start: '2026-10-04',
  household_id: 'h1',
  store_id: 's1',
  store_name: 'Winco',
  added_by: 'sarah',
  adder_name: 'Sarah',
  created_at: ago(minutesAgo),
});
const device = (user_id: string, endpoint: string) => ({
  user_id,
  household_id: 'h1',
  endpoint,
  p256dh: 'k',
  auth: 'a',
});

const run = async () => {
  const { default: notify } = await import('../functions/notify-list-additions.mts');
  await (notify as () => Promise<void>)();
};
const patches = () => calls.filter((c) => c.method === 'PATCH');
const deletes = () => calls.filter((c) => c.method === 'DELETE');
const logLines = () => report.logEvent.mock.calls;

beforeEach(() => {
  vi.resetModules();
  Object.assign(env, {
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    VITE_VAPID_PUBLIC_KEY: 'public',
    VAPID_PRIVATE_KEY: 'private',
    VAPID_SUBJECT: 'mailto:owner@example.com',
  });
  calls = [];
  pending = { items: [], subscriptions: [] };
  push.send.mockResolvedValue({ statusCode: 201 });
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body as string });
    const body = String(url).includes('/rpc/') ? JSON.stringify(pending) : '';
    return Promise.resolve(new Response(body, { status: 200 }));
  });
});
afterEach(() => vi.clearAllMocks());

test('nothing pending: logs zero groups and sends nothing', async () => {
  await run();
  expect(push.send).not.toHaveBeenCalled();
  expect(patches()).toHaveLength(0);
  expect(logLines()).toEqual([
    ['notify_list_additions', expect.objectContaining({ outcome: 'ok', groups: 0, sent: 0 })],
  ]);
});

test('still adding: the newest add is two minutes old, so nothing is sent or marked', async () => {
  pending = {
    items: [item('a'), item('b'), item('c', 2)],
    subscriptions: [device('will', 'https://push/will-1')],
  };
  await run();
  expect(push.send).not.toHaveBeenCalled();
  expect(patches()).toHaveLength(0);
});

test('one ready group: one send per device, and exactly its ids marked', async () => {
  pending = {
    items: [item('a'), item('b')],
    subscriptions: [device('will', 'https://push/will-1'), device('will', 'https://push/will-2')],
  };
  await run();
  expect(push.send).toHaveBeenCalledTimes(2);
  const [subscription, payload, options] = push.send.mock.calls[0]!;
  expect(subscription).toEqual({
    endpoint: 'https://push/will-1',
    keys: { p256dh: 'k', auth: 'a' },
  });
  expect(JSON.parse(payload as string)).toEqual({
    title: 'Sarah has added items to the Winco list!',
    url: '/plan/2026-10-04/shop?store=s1',
  });
  expect(options).toMatchObject({ TTL: 3600 });
  expect(patches()).toHaveLength(1);
  expect(patches()[0]!.url).toBe('https://project.supabase.co/rest/v1/plan_items?id=in.(a,b)');
  expect(Object.keys(JSON.parse(patches()[0]!.body!) as object)).toEqual(['notified_at']);
  expect(logLines()).toEqual([
    ['notify_list_additions', expect.objectContaining({ outcome: 'ok', groups: 1, sent: 2 })],
  ]);
});

test('a 410 prunes that device, and the group still counts when another accepted', async () => {
  pending = {
    items: [item('a')],
    subscriptions: [device('will', 'https://push/dead?x=1'), device('will', 'https://push/live')],
  };
  push.send.mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }));
  await run();
  expect(deletes().map((c) => c.url)).toEqual([
    'https://project.supabase.co/rest/v1/push_subscriptions?endpoint=eq.https%3A%2F%2Fpush%2Fdead%3Fx%3D1',
  ]);
  expect(patches()[0]!.url).toContain('id=in.(a)');
  expect(logLines()[0]![1]).toMatchObject({ pruned: 1, sent: 1 });
  expect(report.reportError).not.toHaveBeenCalled();
});

test('every send failing: nothing marked, one report, and the next run retries', async () => {
  pending = {
    items: [item('a')],
    subscriptions: [device('will', 'https://push/will-1'), device('will', 'https://push/will-2')],
  };
  push.send.mockRejectedValue(Object.assign(new Error('boom'), { statusCode: 503 }));
  await run();
  expect(patches()).toHaveLength(0);
  expect(report.reportError).toHaveBeenCalledTimes(1);
  expect(logLines()).toEqual([
    ['notify_list_additions', expect.objectContaining({ outcome: 'send_failed', sent: 0 })],
  ]);
});

test('expired and recipient-less groups are marked without sending', async () => {
  pending = {
    items: [item('old', 130), { ...item('lonely'), plan_id: 'p2' }],
    subscriptions: [device('sarah', 'https://push/sarah')],
  };
  await run();
  expect(push.send).not.toHaveBeenCalled();
  expect(patches()[0]!.url).toContain('id=in.(old,lonely)');
  expect(logLines()[0]![1]).toMatchObject({ groups: 0, expired: 1 });
});

test('a missing variable reports misconfigured and returns without throwing', async () => {
  env.VAPID_PRIVATE_KEY = undefined;
  await expect(run()).resolves.toBeUndefined();
  expect(calls).toHaveLength(0);
  expect(logLines()).toEqual([
    ['notify_list_additions', expect.objectContaining({ outcome: 'misconfigured' })],
  ]);
});

test('the log line carries no endpoint, key or name', async () => {
  pending = { items: [item('a')], subscriptions: [device('will', 'https://push/will-1')] };
  await run();
  expect(logLines()).toHaveLength(1);
  const line = JSON.stringify(logLines()[0]);
  for (const secret of ['https://push', 'service-role-key', 'private', 'Sarah', 'Winco']) {
    expect(line).not.toContain(secret);
  }
  expect(Object.keys(logLines()[0]![1] as object).sort()).toEqual(
    [
      'duration_ms',
      'events',
      'events_expired',
      'expired',
      'groups',
      'outcome',
      'pruned',
      'sent',
    ].sort(),
  );
});

// #130: events ride on the same run, read and marked on list_events.
const event = (id: string, kind: 'list_finished' | 'list_made', over = {}) => ({
  id,
  plan_id: 'p1',
  week_start: '2026-10-04',
  household_id: 'h1',
  kind,
  actor: 'sarah',
  actor_name: 'Sarah',
  plan_status: 'shopping',
  created_at: ago(1),
  ...over,
});

test('an event is sent once per other device and marked on list_events', async () => {
  pending = {
    items: [],
    events: [event('e1', 'list_finished')],
    subscriptions: [device('will', 'https://push/will-1'), device('sarah', 'https://push/sarah')],
  };
  await run();
  expect(push.send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(push.send.mock.calls[0]![1] as string)).toEqual({
    title: 'Sarah finished the shopping list!',
    url: '/plan/2026-10-04/shop',
  });
  expect(patches().map((c) => c.url)).toEqual([
    'https://project.supabase.co/rest/v1/list_events?id=in.(e1)',
  ]);
  expect(logLines()[0]![1]).toMatchObject({ groups: 0, events: 1, sent: 1 });
});

test('items and events in one run are marked on their own tables', async () => {
  pending = {
    items: [item('a')],
    events: [
      event('e1', 'list_made'),
      event('e2', 'list_made', { plan_id: 'p2', plan_status: 'done' }),
    ],
    subscriptions: [device('will', 'https://push/will-1')],
  };
  await run();
  expect(push.send).toHaveBeenCalledTimes(2);
  expect(
    patches()
      .map((c) => c.url)
      .sort(),
  ).toEqual([
    'https://project.supabase.co/rest/v1/list_events?id=in.(e2,e1)',
    'https://project.supabase.co/rest/v1/plan_items?id=in.(a)',
  ]);
  expect(logLines()[0]![1]).toMatchObject({ groups: 1, events: 1, events_expired: 1 });
});

test('an event whose send fails is not marked', async () => {
  pending = {
    items: [],
    events: [event('e1', 'list_finished')],
    subscriptions: [device('will', 'https://push/will-1')],
  };
  push.send.mockRejectedValue(Object.assign(new Error('boom'), { statusCode: 503 }));
  await run();
  expect(patches()).toHaveLength(0);
  expect(report.reportError).toHaveBeenCalledTimes(1);
});

test('a failed item mark does not stop the event mark', async () => {
  pending = {
    items: [item('a')],
    events: [event('e1', 'list_finished')],
    subscriptions: [device('will', 'https://push/will-1')],
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body as string });
    if (String(url).includes('/rpc/'))
      return Promise.resolve(new Response(JSON.stringify(pending)));
    const status = String(url).includes('plan_items') ? 503 : 200;
    return Promise.resolve(new Response('', { status }));
  });
  await run();
  expect(
    patches()
      .map((c) => c.url.split('?')[0])
      .sort(),
  ).toEqual([
    'https://project.supabase.co/rest/v1/list_events',
    'https://project.supabase.co/rest/v1/plan_items',
  ]);
  expect(logLines()[0]![1]).toMatchObject({ outcome: 'threw' });
});
