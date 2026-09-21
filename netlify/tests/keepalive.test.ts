// @vitest-environment node
// P7-06: the keep-alive's one extra write, the heartbeat the /admin panel
// reads. What matters is that it happens on the success path and only there -
// a broken keep-alive that kept refreshing its own timestamp would report
// itself healthy forever, which is the whole reason the line exists.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const env: Record<string, string | undefined> = {
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
};

vi.stubGlobal('Netlify', { env: { get: (name: string) => env[name] } });

interface Call {
  url: string;
  init?: RequestInit;
}

let calls: Call[];
/** What the next fetch does, in order; the last entry repeats. */
let responses: (Response | Error)[];

const heartbeats = () => calls.filter((c) => c.url.includes('system_heartbeat'));

const run = async () => {
  const { default: keepalive } = await import('../functions/keepalive.mts');
  await (keepalive as () => Promise<void>)();
};

beforeEach(() => {
  vi.resetModules();
  calls = [];
  responses = [new Response('[]', { status: 200 })];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)]!;
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next.clone());
  });
});
afterEach(() => vi.clearAllMocks());

test('a successful check upserts the heartbeat', async () => {
  await run();
  const beat = heartbeats();
  expect(beat).toHaveLength(1);
  expect(beat[0]!.url).toBe('https://project.supabase.co/rest/v1/system_heartbeat');
  const headers = beat[0]!.init?.headers as Record<string, string>;
  // An upsert, keyed on the primary key, so one row is reused rather than a
  // second one appearing every three days.
  expect(headers.prefer).toBe('resolution=merge-duplicates');
  expect(headers.authorization).toBe('Bearer service-role-key');
  const body = JSON.parse(String(beat[0]!.init?.body)) as Record<string, string>;
  expect(body.name).toBe('keepalive');
  expect(Number.isNaN(Date.parse(body.last_run_at!))).toBe(false);
});

test('a non-2xx check leaves the previous timestamp alone', async () => {
  responses = [new Response('nope', { status: 503 })];
  await run();
  expect(heartbeats()).toHaveLength(0);
});

test('a check that times out leaves the previous timestamp alone', async () => {
  responses = [new Error('The operation was aborted due to timeout')];
  await run();
  expect(heartbeats()).toHaveLength(0);
});

// The project is awake either way, so a heartbeat that fails must not take the
// keep-alive's own result down with it.
test('a heartbeat that fails does not fail the run', async () => {
  responses = [new Response('[]', { status: 200 }), new Error('heartbeat exploded')];
  await expect(run()).resolves.toBeUndefined();
  expect(heartbeats()).toHaveLength(1);
});

test('a missing service-role key makes no request at all', async () => {
  env.SUPABASE_SERVICE_ROLE_KEY = undefined;
  await run();
  expect(calls).toHaveLength(0);
  env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
});
