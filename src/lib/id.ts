// A random id that survives an insecure context. `crypto.randomUUID()` is
// specced secure-context only: on a plain-http origin — the LAN dev server
// opened from a phone, `http://192.168.1.x:5173` — `crypto` exists but
// `randomUUID` is undefined, and calling it throws. `getRandomValues` carries
// no such restriction, so it fills in. Nothing here needs to be
// cryptographically strong; these ids only have to be unique.

function fill(bytes: Uint8Array<ArrayBuffer>): void {
  const source = globalThis.crypto as Crypto | undefined;
  if (typeof source?.getRandomValues === 'function') {
    source.getRandomValues(bytes);
    return;
  }
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
}

/** A UUID v4, from `crypto.randomUUID` where it exists and by hand where it does not. */
export function randomId(): string {
  const source = globalThis.crypto as Crypto | undefined;
  if (typeof source?.randomUUID === 'function') return source.randomUUID();

  const bytes = new Uint8Array(16);
  fill(bytes);
  // RFC 4122: version 4 in the high nibble of byte 6, variant 1 in byte 8.
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
