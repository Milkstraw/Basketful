// Cook mode wake lock (PLAN.md screen 9 / section 6: "wake lock needs iOS
// 16.4+ and degrades to nothing on older"). Requests navigator.wakeLock
// while mounted, re-acquiring on visibilitychange since the OS releases the
// lock whenever the tab is hidden. Feature-detected: a no-op where the API
// does not exist.
import { useEffect } from 'react';

export function useWakeLock(enabled = true): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel = lock;
      } catch {
        // ponytail: no retry loop. A request can reject (backgrounded tab,
        // low battery, unsupported) and that just means the screen can
        // sleep, same as it would on an old iOS without the API at all.
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void sentinel?.release();
    };
  }, [enabled]);
}
