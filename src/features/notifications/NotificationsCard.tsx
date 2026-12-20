// #71: offers notifications once, at the top of the library, where a fresh
// login lands. Never on the shopping screen, which is opened mid-shop.
// Dismissal is per device, like permission and subscriptions.
// Spec: docs/specs/71-list-push-notifications.md.
import { useState } from 'react';
import { X } from 'lucide-react';
import { toastError } from '@/components/toastError';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/AuthProvider';
import { HOME_SCREEN_STEPS } from './NotificationsSection';
import { VAPID_PUBLIC_KEY, readNotificationSupport, subscribeThisDevice } from './pushApi';

export const DISMISSED_KEY = 'basketful:notify-card-dismissed';

function dismissedHere(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function NotificationsCard() {
  const userId = useSession()?.user.id;
  const [support, setSupport] = useState(readNotificationSupport);
  const [dismissed, setDismissed] = useState(dismissedHere);
  const [busy, setBusy] = useState(false);

  if (!VAPID_PUBLIC_KEY || dismissed || (support !== 'ask' && support !== 'needs-install')) {
    return null;
  }

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Private mode: it hides for this visit only.
    }
    setDismissed(true);
  };

  return (
    <section className="mb-5 flex items-start gap-3 rounded-card bg-surface p-5">
      <div className="flex flex-1 flex-col gap-3">
        <h2 className="text-card-title">Know when the list changes</h2>
        <p className="text-row text-muted">
          {support === 'needs-install'
            ? HOME_SCREEN_STEPS
            : 'Get a notification when someone adds to a store’s list, even with the app closed.'}
        </p>
        {support === 'ask' && (
          <Button
            className="self-start"
            disabled={busy || !userId}
            onClick={() => {
              setBusy(true);
              subscribeThisDevice(userId!)
                .catch((error: unknown) => {
                  toastError(
                    'E1715',
                    'Could not turn on notifications. Try again in Settings.',
                    error,
                    { scope: 'push.card' },
                  );
                })
                .finally(() => {
                  setSupport(readNotificationSupport());
                  setBusy(false);
                });
            }}
          >
            Turn on
          </Button>
        )}
      </div>
      <Button
        variant="ghost"
        aria-label="Dismiss"
        className="-mt-2 -mr-2 size-12 rounded-full px-0"
        onClick={dismiss}
      >
        <X />
      </Button>
    </section>
  );
}
