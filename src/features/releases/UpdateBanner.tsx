// REL-04: a newer deploy is waiting. Shown once in AppShell, beside the
// offline banner and in its style. The user reloads when it suits them - a
// reload mid-shop is theirs to choose, never ours.
import { RefreshCw } from 'lucide-react';
import { useUpdateAvailable } from './useUpdateAvailable';

export function UpdateBanner({ reload = () => window.location.reload() }: { reload?: () => void }) {
  const available = useUpdateAvailable();
  if (!available) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-card bg-sand py-1 pr-1 pl-4 text-[13px] text-ink"
    >
      <span>A new version of Basketful is ready.</span>
      <button
        type="button"
        onClick={reload}
        className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-full px-4 font-semibold outline-none hover:bg-surface/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <RefreshCw className="size-4" aria-hidden /> Reload
      </button>
    </div>
  );
}
