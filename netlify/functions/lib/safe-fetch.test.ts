// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { FetchError, isPrivateAddress, safeFetch, type SafeFetchOptions } from './safe-fetch';

const html = (type: string) => type === 'text/html';
const base: SafeFetchOptions = { maxBytes: 1024, timeoutMs: 2000, acceptContentType: html };
// The test server lives on loopback, so only that one address is let through.
const localOnly = {
  ...base,
  isBlockedAddress: (a: string) => a !== '127.0.0.1' && isPrivateAddress(a),
};

let server: Server;
let origin: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    const path = req.url ?? '/';
    if (path === '/page') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<h1>ok</h1>');
    } else if (path === '/to-private') {
      res.writeHead(302, { location: 'http://10.0.0.1/admin' }).end();
    } else if (path === '/to-relative') {
      res.writeHead(302, { location: '/page' }).end();
    } else if (path.startsWith('/loop')) {
      res.writeHead(302, { location: `/loop${path.length}` }).end();
    } else if (path === '/big') {
      res.writeHead(200, { 'content-type': 'text/html' }).end('x'.repeat(5000));
    } else if (path === '/bomb') {
      res
        .writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' })
        .end(gzipSync('x'.repeat(50_000)));
    } else if (path === '/gzip') {
      res
        .writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' })
        .end(gzipSync('<p>zipped</p>'));
    } else if (path === '/pdf') {
      res.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF');
    } else if (path === '/forbidden') {
      res.writeHead(403, { 'content-type': 'text/html' }).end('Access Denied');
    } else if (path === '/slow') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.write('<p>');
      // Never ends; the timeout has to cut it off.
    } else if (path === '/agent') {
      res.writeHead(200, { 'content-type': 'text/html' }).end(req.headers['user-agent']);
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

async function failure(promise: Promise<unknown>): Promise<FetchError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(FetchError);
  return error as FetchError;
}

// Spec section 10, netlify/functions/lib/extract: the SSRF cases.
describe('spec section 10 SSRF', () => {
  test('http://127.0.0.1 is rejected', async () => {
    expect((await failure(safeFetch(`${origin}/page`, base))).code).toBe('blocked_host');
  });

  test('http://10.0.0.1 is rejected', async () => {
    expect((await failure(safeFetch('http://10.0.0.1/', base))).code).toBe('blocked_host');
  });

  test('file:///etc/passwd is rejected', async () => {
    expect((await failure(safeFetch('file:///etc/passwd', base))).code).toBe('bad_url');
  });

  test('a redirect to a private IP is rejected', async () => {
    expect((await failure(safeFetch(`${origin}/to-private`, localOnly))).code).toBe('blocked_host');
  });
});

describe('address checks', () => {
  test.each([
    ['127.0.0.1', true],
    ['10.1.2.3', true],
    ['172.16.0.1', true],
    ['172.32.0.1', false],
    ['192.168.1.1', true],
    ['169.254.169.254', true],
    ['100.64.0.1', true],
    ['0.0.0.0', true],
    ['::1', true],
    ['fe80::1', true],
    ['fd00::1', true],
    ['::ffff:10.0.0.1', true],
    ['8.8.8.8', false],
    ['2606:4700:4700::1111', false],
    ['not-an-ip', true],
  ])('%s private: %s', (address, expected) => {
    expect(isPrivateAddress(address)).toBe(expected);
  });

  test('a hostname that resolves to loopback is rejected at lookup', async () => {
    const port = (server.address() as AddressInfo).port;
    expect((await failure(safeFetch(`http://localhost:${port}/page`, base))).code).toBe(
      'blocked_host',
    );
  });

  test('bracketed IPv6 literal and credentials in the URL are rejected', async () => {
    expect((await failure(safeFetch('http://[::1]/', base))).code).toBe('blocked_host');
    expect((await failure(safeFetch('https://user:pw@example.com/', base))).code).toBe('bad_url');
  });
});

describe('fetching', () => {
  test('returns the body, final URL, and content type; sends a browser User-Agent', async () => {
    const page = await safeFetch(`${origin}/to-relative`, localOnly);
    expect(page).toMatchObject({ url: `${origin}/page`, status: 200 });
    expect(page.contentType).toBe('text/html; charset=utf-8');
    expect(page.body.toString()).toBe('<h1>ok</h1>');
    const agent = await safeFetch(`${origin}/agent`, localOnly);
    expect(agent.body.toString()).toMatch(/^Mozilla\/5\.0/);
  });

  test('decompresses gzip', async () => {
    expect((await safeFetch(`${origin}/gzip`, localOnly)).body.toString()).toBe('<p>zipped</p>');
  });

  test('at most 5 redirects', async () => {
    expect((await failure(safeFetch(`${origin}/loop`, localOnly))).code).toBe('too_many_redirects');
  });

  test('size cap applies to the body and to decompressed bytes', async () => {
    expect((await failure(safeFetch(`${origin}/big`, localOnly))).code).toBe('too_large');
    expect((await failure(safeFetch(`${origin}/bomb`, localOnly))).code).toBe('too_large');
  });

  test('content type outside the allowed set is rejected', async () => {
    expect((await failure(safeFetch(`${origin}/pdf`, localOnly))).code).toBe('bad_content_type');
  });

  test('a 403 carries its status', async () => {
    const error = await failure(safeFetch(`${origin}/forbidden`, localOnly));
    expect(error).toMatchObject({ code: 'http_error', status: 403 });
  });

  test('a body that never finishes times out', async () => {
    const error = await failure(safeFetch(`${origin}/slow`, { ...localOnly, timeoutMs: 200 }));
    expect(error.code).toBe('timeout');
  });
});
