import { describe, expect, test } from 'vitest';
import { notificationSupport, urlBase64ToUint8Array, type PushEnvironment } from './push';

describe('urlBase64ToUint8Array', () => {
  test('decodes base64url, padding and all', () => {
    // "hi?>" is aGk/Pg== in base64, aGk_Pg in base64url.
    expect(Array.from(urlBase64ToUint8Array('aGk_Pg'))).toEqual([104, 105, 63, 62]);
  });

  test('a VAPID public key is a 65-byte uncompressed point', () => {
    const key =
      'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
    const bytes = urlBase64ToUint8Array(key);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(4);
  });
});

describe('notificationSupport', () => {
  const desktop: PushEnvironment = {
    hasPushManager: true,
    hasNotification: true,
    permission: 'default',
    isIOS: false,
    isStandalone: false,
  };

  test('desktop Chrome, not installed, undecided: ask', () => {
    expect(notificationSupport(desktop)).toBe('ask');
  });

  test('granted and denied', () => {
    expect(notificationSupport({ ...desktop, permission: 'granted' })).toBe('granted');
    expect(notificationSupport({ ...desktop, permission: 'denied' })).toBe('denied');
  });

  test('iOS in a Safari tab needs the Home Screen app', () => {
    expect(
      notificationSupport({
        hasPushManager: false,
        hasNotification: false,
        permission: undefined,
        isIOS: true,
        isStandalone: false,
      }),
    ).toBe('needs-install');
  });

  test('the iOS Home Screen app asks like anything else', () => {
    expect(notificationSupport({ ...desktop, isIOS: true, isStandalone: true })).toBe('ask');
  });

  test('no PushManager or no Notification: unsupported', () => {
    expect(notificationSupport({ ...desktop, hasPushManager: false })).toBe('unsupported');
    expect(notificationSupport({ ...desktop, hasNotification: false, permission: undefined })).toBe(
      'unsupported',
    );
  });
});
