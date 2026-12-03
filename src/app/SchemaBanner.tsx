// #87: the database is behind the code. Shown in AppShell beside the offline
// and update banners, in their style. It does not block anything: the app
// keeps working, and the owner is the one who can fix it, so the words say so
// plainly. Dismissed means dismissed until the app is reloaded.
import { useState } from 'react';
import { X } from 'lucide-react';
import { ErrorCode } from '@/components/ErrorCode';
import { dismissSchemaBanner, isSchemaBannerDismissed } from './schemaDismissed';
import { useSchemaStatus } from './useSchemaStatus';

export function SchemaBanner() {
  const status = useSchemaStatus();
  const [dismissed, setDismissed] = useState(isSchemaBannerDismissed);
  if (status !== 'behind' || dismissed) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-card bg-sand py-1 pr-1 pl-4 text-[13px] text-ink"
    >
      <span>
        The database needs an update. Some features may not work until it&rsquo;s applied.{' '}
        <ErrorCode code="E1004" />
      </span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          dismissSchemaBanner();
          setDismissed(true);
        }}
        className="flex size-12 shrink-0 items-center justify-center rounded-full outline-none hover:bg-surface/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
