// #71: pure helpers for Web Push. No browser globals here: the caller reads
// them and passes plain values, so every state is testable without a browser.
// Spec: docs/specs/71-list-push-notifications.md.

/** The VAPID public key, base64url as `web-push generate-vapid-keys` prints it, as bytes. */
export function urlBase64ToUint8Array(key: string): Uint8Array<ArrayBuffer> {
  const base64 = (key + '='.repeat((4 - (key.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export type NotificationSupport = 'unsupported' | 'needs-install' | 'ask' | 'granted' | 'denied';

export interface PushEnvironment {
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: NotificationPermission | undefined;
  /** iOS Safari, told apart the way InstallSection does: `'standalone' in navigator`. */
  isIOS: boolean;
  isStandalone: boolean;
}

export function notificationSupport(env: PushEnvironment): NotificationSupport {
  // iOS only exposes Web Push to the Home Screen app; in a Safari tab the API
  // is missing, which would otherwise read as "unsupported".
  if (env.isIOS && !env.isStandalone) return 'needs-install';
  if (!env.hasPushManager || !env.hasNotification) return 'unsupported';
  if (env.permission === 'granted') return 'granted';
  if (env.permission === 'denied') return 'denied';
  return 'ask';
}
