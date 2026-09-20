// P6-04. An installed iOS app keeps its own storage container, so it is not
// subject to the 7-day script-writable cap that applies to Safari browsing -
// but "its own" is not "permanent", and the system can still evict it under
// pressure. An evicted container is one of the three things that present
// identically as "signed out" (see docs/specs/P6-session-durability.md), and
// it is the one nothing else can rule out. Asking costs a line; the answer is
// what makes a sign-out report readable when one arrives.
import { RELEASE, formatLogLine, serializeError } from './report';

// Once per load, not per render: a second ask would answer from the same
// browser-level decision anyway, and two lines in the log read as two events.
let asked = false;

function log(fields: Record<string, unknown>): void {
  console.info(
    formatLogLine('info', RELEASE, new Date().toISOString(), {
      scope: 'storage.persist',
      ...fields,
    }),
  );
}

export function requestPersistentStorage(): void {
  if (asked) return;
  asked = true;
  // Absent on iOS Safari today and on anything older, where there is nothing
  // to ask and nothing to report.
  const persist = navigator.storage?.persist?.bind(navigator.storage);
  if (!persist) return;
  // This runs at module scope in main.tsx, before createRoot. A throw here
  // would stop the module and leave a blank page, which is the one failure
  // mode nobody can read - so a stubbed or sandboxed implementation that
  // throws synchronously is caught as well as one that rejects.
  try {
    persist().then(
      (granted) => log({ granted }),
      (error: unknown) => log({ granted: null, error: serializeError(error) }),
    );
  } catch (error) {
    log({ granted: null, error: serializeError(error) });
  }
}
