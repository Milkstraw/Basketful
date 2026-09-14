// Fetching a URL a user typed, without letting it reach our own network
// (spec 4.4 safety). Shared by import-recipe and fetch-image.
//
// Built on node:http(s) rather than fetch so the address check runs inside
// the socket's DNS lookup: the address checked is the address connected to,
// so a hostname that resolves public for a check and private for the
// connection (DNS rebinding) cannot slip through.
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import type { Readable } from 'node:stream';

export type FetchErrorCode =
  | 'bad_url'
  | 'blocked_host'
  | 'timeout'
  | 'too_large'
  | 'too_many_redirects'
  | 'bad_content_type'
  | 'http_error'
  | 'network';

export class FetchError extends Error {
  constructor(
    readonly code: FetchErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'FetchError';
  }
}

/** The HTTP status a function answers with for each failure. */
export const FETCH_ERROR_STATUS: Record<FetchErrorCode, number> = {
  bad_url: 400,
  blocked_host: 400,
  bad_content_type: 415,
  too_large: 413,
  too_many_redirects: 502,
  http_error: 502,
  network: 502,
  timeout: 504,
};

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // RFC 1918
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, including cloud metadata at 169.254.169.254
  ['172.16.0.0', 12], // RFC 1918
  ['192.168.0.0', 16], // RFC 1918
  ['224.0.0.0', 3], // multicast and reserved
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

/** Loopback, link-local, private, and reserved addresses. IPv4-mapped IPv6 is checked as IPv4. */
export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return true; // not an address at all: refuse rather than guess
  return blocked.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

export interface SafeFetchOptions {
  maxBytes: number;
  /** Covers every redirect hop and the body, not each request separately. */
  timeoutMs: number;
  maxRedirects?: number;
  /** Given the response's media type ("text/html"), lowercased, without parameters. */
  acceptContentType: (mediaType: string) => boolean;
  headers?: Record<string, string>;
  /** Tests only: loosen the address check so a local server can stand in for the internet. */
  isBlockedAddress?: (address: string) => boolean;
}

export interface SafeFetchResult {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

const BROWSER_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  'accept-language': 'en-US,en;q=0.9',
  'accept-encoding': 'gzip, deflate, br',
};

function checkedUrl(raw: string, base: string | undefined, isBlocked: (a: string) => boolean) {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    throw new FetchError('bad_url', 'Not a valid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new FetchError('bad_url', 'Only http and https URLs can be imported');
  }
  if (url.username || url.password)
    throw new FetchError('bad_url', 'URLs with credentials are refused');
  // An address literal never reaches the DNS lookup, so it is checked here.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && isBlocked(host))
    throw new FetchError('blocked_host', 'That address is private');
  return url;
}

function guardedLookup(isBlocked: (a: string) => boolean): LookupFunction {
  return (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
      if (error) return callback(error, '', 0);
      if (!addresses.length || addresses.some((a) => isBlocked(a.address))) {
        return callback(
          new FetchError('blocked_host', 'That host resolves to a private address'),
          '',
          0,
        );
      }
      if (options.all)
        return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
      callback(null, addresses[0]!.address, addresses[0]!.family);
    });
  };
}

function decoded(res: http.IncomingMessage): Readable {
  switch ((res.headers['content-encoding'] ?? '').toLowerCase()) {
    case 'gzip':
    case 'x-gzip':
      return res.pipe(createGunzip());
    case 'deflate':
      return res.pipe(createInflate());
    case 'br':
      return res.pipe(createBrotliDecompress());
    default:
      return res;
  }
}

function request(
  url: URL,
  headers: Record<string, string>,
  lookup: LookupFunction,
  signal: AbortSignal,
) {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const req = client.get(url, { headers, lookup, signal }, resolve);
    req.on('error', reject);
  });
}

/** GET a user-supplied URL under the spec 4.4 rules. Throws FetchError. */
export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions,
): Promise<SafeFetchResult> {
  const isBlocked = options.isBlockedAddress ?? isPrivateAddress;
  const lookup = guardedLookup(isBlocked);
  const signal = AbortSignal.timeout(options.timeoutMs);
  const headers = { ...BROWSER_HEADERS, ...options.headers };
  const maxRedirects = options.maxRedirects ?? 5;

  try {
    let url = checkedUrl(rawUrl, undefined, isBlocked);
    for (let hop = 0; ; hop++) {
      const res = await request(url, headers, lookup, signal);
      const status = res.statusCode ?? 0;

      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (hop >= maxRedirects) throw new FetchError('too_many_redirects', 'Too many redirects');
        // The next hop goes through the same URL and address checks.
        url = checkedUrl(res.headers.location, url.href, isBlocked);
        continue;
      }
      if (status < 200 || status >= 300) {
        res.resume();
        throw new FetchError('http_error', `The site answered ${status}`, status);
      }

      const contentType = res.headers['content-type'] ?? '';
      const mediaType = contentType.split(';')[0]!.trim().toLowerCase();
      if (!options.acceptContentType(mediaType)) {
        res.resume();
        throw new FetchError(
          'bad_content_type',
          `Unexpected content type ${mediaType || '(none)'}`,
        );
      }
      const declared = Number(res.headers['content-length']);
      if (declared > options.maxBytes) {
        res.destroy();
        throw new FetchError('too_large', 'The page is too large');
      }

      // Counted after decompression, so a small gzip bomb cannot get past the cap.
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of decoded(res)) {
        size += (chunk as Buffer).length;
        if (size > options.maxBytes) {
          res.destroy();
          throw new FetchError('too_large', 'The page is too large');
        }
        chunks.push(chunk as Buffer);
      }
      return { url: url.href, status, contentType, body: Buffer.concat(chunks) };
    }
  } catch (error) {
    if (error instanceof FetchError) throw error;
    if (signal.aborted) throw new FetchError('timeout', 'The site took too long to answer');
    // Node wraps a lookup failure; surface our own refusal rather than a generic network error.
    const cause = (error as { cause?: unknown }).cause;
    if (cause instanceof FetchError) throw cause;
    throw new FetchError('network', error instanceof Error ? error.message : 'Network error');
  }
}
