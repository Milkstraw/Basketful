import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorCode } from '@/components/ErrorCode';
import { Button } from '@/components/ui/button';
import { isProjectPaused } from '@/lib/paused';
import { reportError, serializeError } from '@/lib/report';
import { PausedScreen } from './DatabaseGate';

interface State {
  failed: boolean;
  /** Kept only to show the cause in dev; production renders the banner alone. */
  error: unknown;
}

// Last-resort banner for render errors (spec 12 "Error: inline banner with
// retry"). Data-fetch errors are handled closer to where they happen.
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false, error: null };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const code = isProjectPaused(error) ? 'E1003' : 'E1001';
    reportError(error, { componentStack: info.componentStack, code });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // A paused project can reach here rather than DatabaseGate: AuthGate
    // rethrows its failed household query, and this boundary sits above the
    // gate. Recognising it here means the right screen wins whichever path
    // the error takes, instead of depending on which update React commits
    // first.
    if (isProjectPaused(this.state.error)) return <PausedScreen />;
    return (
      <main className="mx-auto flex max-w-[720px] flex-col items-start gap-4 px-6 py-12">
        <h1 className="text-heading">
          Something <b className="font-bold">broke</b>
        </h1>
        <p className="text-body text-muted">The error was logged. Reloading usually fixes it.</p>
        {/* A render error is always ours, so the copy carries what it said (#115). */}
        <ErrorCode code="E1001" cause={this.state.error} />
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <DevDetail error={this.state.error} />
      </main>
    );
  }
}

/**
 * In dev the cause goes on the screen, not only into the console. A crash
 * found on a phone has no console to open, and the generic banner alone cost a
 * whole session to chase down once (issue #49).
 */
function DevDetail({ error }: { error: unknown }) {
  if (!import.meta.env.DEV || error === null) return null;
  const { name, message, stack } = serializeError(error);
  return (
    <details className="w-full rounded-card bg-surface p-4 text-left">
      <summary className="text-row font-semibold">
        {name}: {message}
      </summary>
      {stack && (
        <pre className="mt-2 overflow-x-auto text-[12px] whitespace-pre-wrap text-muted">
          {stack}
        </pre>
      )}
    </details>
  );
}
