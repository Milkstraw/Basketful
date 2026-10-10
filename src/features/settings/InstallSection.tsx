// P3-01 install prompt copy. Chrome/Android/desktop fire `beforeinstallprompt`
// and we can trigger the native install sheet directly; iOS Safari never
// fires it (P0-10a already had the owners install manually), so that path
// just gets the manual steps instead. Hidden once already installed
// (`display-mode: standalone`, or iOS's `navigator.standalone`).
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallSection() {
  const [installed, setInstalled] = useState(isStandalone);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (installed) return;
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [installed]);

  if (installed) return null;

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Install Basketful</h2>
      <p className="text-row text-muted">
        Add Basketful to your home screen for a full-screen view and quicker access while you shop.
      </p>
      {deferred ? (
        <Button
          onClick={async () => {
            await deferred.prompt();
            await deferred.userChoice;
            setDeferred(null);
          }}
          className="self-start"
        >
          Install
        </Button>
      ) : (
        <p className="text-meta text-muted">
          iPhone: tap Share, then &ldquo;Add to Home Screen&rdquo;. Android Chrome: open the menu
          and tap &ldquo;Install app&rdquo;.
        </p>
      )}
    </section>
  );
}
