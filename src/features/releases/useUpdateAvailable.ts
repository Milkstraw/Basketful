// REL-04: whether a newer deploy is waiting while this one keeps running. An
// installed iPhone app resumes on the JavaScript it loaded days ago; a fresh
// launch already gets the latest (sw.js serves navigations network-first), so
// the check runs on resume and on a slow poll while visible, never on mount.
//
// Compares build ids, not versions: any deploy ships new code, bumped or not.
// Every failure reads as "nothing new" and goes unreported - this is a hint,
// and a phone on a bad signal would otherwise fill Sentry with it.
import { useEffect, useState } from 'react';
import { isDifferentBuild } from '@/lib/releases';

export const UPDATE_POLL_MS = 30 * 60_000;

async function fetchVersionFile(): Promise<unknown> {
  const response = await fetch('/version.json', { cache: 'no-store' });
  return response.ok ? response.json() : null;
}

export function useUpdateAvailable(
  running: string = import.meta.env.VITE_APP_RELEASE,
  fetchFile: () => Promise<unknown> = fetchVersionFile,
): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (available || !running || running === 'dev') return;
    let cancelled = false;
    let inFlight = false;

    const check = async () => {
      if (document.visibilityState !== 'visible' || inFlight) return;
      inFlight = true;
      try {
        const file = await fetchFile();
        if (!cancelled && isDifferentBuild(running, file)) setAvailable(true);
      } catch {
        // Offline, a malformed file, a deploy mid-upload: try again next time.
      } finally {
        inFlight = false;
      }
    };

    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, UPDATE_POLL_MS);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [available, running, fetchFile]);

  return available;
}
