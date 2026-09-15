// Spec 12 "Offline" state, shown once in AppShell so every screen gets it
// for free: "a thin banner ... when navigator.onLine is false; check-offs
// still work optimistically" (already true of the P2-08 realtime toggles).
import { useOnlineStatus } from '@/lib/useOnlineStatus';

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      className="mb-4 rounded-card bg-sand px-4 py-2.5 text-center text-[13px] text-ink"
    >
      Offline. Changes will sync when you&rsquo;re back.
    </div>
  );
}
