// #71: this device's push subscription. The browser half of the pure helpers
// in src/lib/push.ts. Spec: docs/specs/71-list-push-notifications.md.
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/auth/AuthProvider';
import { isStandalone } from '@/features/settings/InstallSection';
import { notificationSupport, urlBase64ToUint8Array, type NotificationSupport } from '@/lib/push';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';

export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

// Turning the switch off leaves permission granted, so without this the
// launch-time sync would quietly subscribe the device again.
const OFF_KEY = 'basketful:push-off';

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean) {
  try {
    if (on) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
  } catch {
    // Private mode: the setting lasts as long as the page.
  }
}

export function readNotificationSupport(): NotificationSupport {
  return notificationSupport({
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : undefined,
    isIOS: 'standalone' in navigator,
    isStandalone: isStandalone(),
  });
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

async function saveSubscription(userId: string, subscription: PushSubscription) {
  const json = subscription.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint: subscription.endpoint,
      p256dh: json.keys?.p256dh ?? '',
      auth: json.keys?.auth ?? '',
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'endpoint' },
  );
  if (error) throw error;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const bytes = new Uint8Array(a);
  return bytes.every((byte, i) => byte === b[i]);
}

async function subscribe(userId: string) {
  const registration = await navigator.serviceWorker.ready;
  const key = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
  let subscription = await registration.pushManager.getSubscription();
  // After the VAPID pair is rotated, a subscription made with the old key is
  // refused by the push service, so it is replaced rather than kept.
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  // A rotated endpoint comes back as a new one and gets its own row; the old
  // row is pruned by the notifier the first time it answers 410.
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  await saveSubscription(userId, subscription);
}

/** From a tap only: this is the one place the permission prompt may appear. */
export async function subscribeThisDevice(userId: string): Promise<NotificationPermission> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission;
  writeFlag(OFF_KEY, false);
  await subscribe(userId);
  return permission;
}

/** This device only; the other devices keep theirs. */
export async function unsubscribeThisDevice() {
  const subscription = await currentSubscription();
  if (subscription) {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', subscription.endpoint);
    // Before the flag, so a failed delete leaves the switch on and the launch
    // sync still in charge, rather than a device that is off only on screen.
    if (error) throw error;
    await subscription.unsubscribe();
  }
  writeFlag(OFF_KEY, true);
}

/** Whether this device is subscribed, for the Settings switch. */
export function useDeviceSubscribed(enabled: boolean) {
  return useQuery({
    queryKey: ['push-subscribed'],
    enabled,
    queryFn: async () => !readFlag(OFF_KEY) && (await currentSubscription()) !== null,
  });
}

/**
 * Once per launch: when permission is already granted, subscribe again and
 * refresh the row, so a rotated endpoint or a cleared row heals itself.
 * Never asks for permission.
 */
export function usePushSync() {
  const userId = useSession()?.user.id;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!userId || !VAPID_PUBLIC_KEY || readFlag(OFF_KEY)) return;
    if (readNotificationSupport() !== 'granted') return;
    subscribe(userId)
      .then(() => queryClient.invalidateQueries({ queryKey: ['push-subscribed'] }))
      .catch((error: unknown) => reportError(error, { scope: 'push.sync' }));
  }, [userId, queryClient]);
}
