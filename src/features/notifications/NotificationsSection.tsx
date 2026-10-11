// #71: Settings > Notifications. One state per notificationSupport() answer.
// Nothing here asks for permission except the button's tap.
// Spec: docs/specs/71-list-push-notifications.md.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Switch } from '@/components/Switch';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/AuthProvider';
import { reportError } from '@/lib/report';
import {
  VAPID_PUBLIC_KEY,
  readNotificationSupport,
  subscribeThisDevice,
  unsubscribeThisDevice,
  useDeviceSubscribed,
} from './pushApi';

export const HOME_SCREEN_STEPS =
  'Notifications work in the Home Screen app. In Safari, tap Share, then “Add to Home Screen”, and open Basketful from there.';

export function NotificationsSection() {
  const userId = useSession()?.user.id;
  const [support, setSupport] = useState(readNotificationSupport);
  const [busy, setBusy] = useState(false);
  const subscribed = useDeviceSubscribed(support === 'granted');
  const queryClient = useQueryClient();

  if (!VAPID_PUBLIC_KEY || support === 'unsupported') return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      reportError(error, { scope: 'push.settings' });
      toast.error('Could not change notifications. Try again.');
    } finally {
      setSupport(readNotificationSupport());
      await queryClient.invalidateQueries({ queryKey: ['push-subscribed'] });
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Notifications</h2>
      {support === 'needs-install' && <p className="text-row text-muted">{HOME_SCREEN_STEPS}</p>}
      {support === 'ask' && (
        <>
          <p className="text-row text-muted">
            Get a notification on this device when someone adds to a store&rsquo;s list.
          </p>
          <Button
            className="self-start"
            disabled={busy || !userId}
            onClick={() => void run(async () => void (await subscribeThisDevice(userId!)))}
          >
            Turn on notifications
          </Button>
        </>
      )}
      {support === 'granted' && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-row">When someone adds to a store&rsquo;s list</p>
          <Switch
            on={!!subscribed.data}
            label="Notify me when someone adds to a list"
            disabled={busy || !userId || subscribed.isPending}
            onChange={(on) =>
              void run(async () => {
                if (on) await subscribeThisDevice(userId!);
                else await unsubscribeThisDevice();
              })
            }
          />
        </div>
      )}
      {support === 'denied' && (
        <p className="text-row text-muted">
          Notifications are blocked for Basketful on this device. Turn them on in your phone&rsquo;s
          Settings, under Notifications. On iPhone, if Basketful is not listed there, the only fix
          is removing it from the Home Screen and adding it again, which signs you out.
        </p>
      )}
    </section>
  );
}
