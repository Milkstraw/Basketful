// Two states the app cannot work in, each of which used to surface as either a
// blank page or a generic "Something broke": the build shipped without its
// Supabase variables, and the Supabase project is paused. Both are fixed by
// the owner somewhere else, so the screen's job is to name the thing and say
// where to go.
import { useSyncExternalStore, type ReactNode } from 'react';
import { DatabaseZap, KeyRound } from 'lucide-react';
import { ErrorCode } from '@/components/ErrorCode';
import { Button } from '@/components/ui/button';
import { supabaseConfig } from '@/lib/env';
import type { ErrorCode as Code } from '@/lib/errorCodes';
import { getSnapshot, subscribe } from './dbStatus';

function Screen({
  icon,
  title,
  children,
  action,
  code,
}: {
  icon: ReactNode;
  title: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  code: Code;
}) {
  return (
    <main role="alert" className="mx-auto flex max-w-[720px] flex-col items-start gap-4 px-6 py-12">
      <div className="text-muted [&_svg]:size-8">{icon}</div>
      <h1 className="text-heading">{title}</h1>
      <div className="flex flex-col gap-2 text-body text-muted">{children}</div>
      <ErrorCode code={code} />
      {action}
    </main>
  );
}

function NotConfigured({ missing }: { missing: string[] }) {
  return (
    <Screen
      code="E1002"
      icon={<KeyRound />}
      title={
        <>
          Not <b className="font-bold">configured</b>
        </>
      }
    >
      <p>
        This build went out without {missing.length === 1 ? 'a setting' : 'settings'} it needs:{' '}
        <b className="font-semibold text-ink">{missing.join(' and ')}</b>.
      </p>
      <p>
        Set {missing.length === 1 ? 'it' : 'them'} on Netlify under Site configuration → Environment
        variables, then deploy again. They are read at build time, so a redeploy is what picks them
        up — restarting the app will not.
      </p>
    </Screen>
  );
}

export function PausedScreen() {
  return (
    <Screen
      code="E1003"
      icon={<DatabaseZap />}
      title={
        <>
          Database <b className="font-bold">paused</b>
        </>
      }
      action={<Button onClick={() => window.location.reload()}>Reload</Button>}
    >
      <p>
        Supabase pauses a free project after 7 days without activity, and it does not come back on
        its own.
      </p>
      <p>
        Restore the project from the Supabase dashboard, then reload this page. Nothing has been
        lost — a paused project keeps its data.
      </p>
    </Screen>
  );
}

/** Renders the app, or the one screen that explains why it cannot run. */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const paused = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (supabaseConfig.missing.length) return <NotConfigured missing={supabaseConfig.missing} />;
  if (paused) return <PausedScreen />;
  return <>{children}</>;
}
