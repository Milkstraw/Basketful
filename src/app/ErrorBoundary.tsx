import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { reportError } from '@/lib/report';

// Last-resort banner for render errors (spec 12 "Error: inline banner with
// retry"). Data-fetch errors are handled closer to where they happen.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, { componentStack: info.componentStack });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto flex max-w-[720px] flex-col items-start gap-4 px-6 py-12">
        <h1 className="text-heading">
          Something <b className="font-bold">broke</b>
        </h1>
        <p className="text-body text-muted">The error was logged. Reloading usually fixes it.</p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </main>
    );
  }
}
