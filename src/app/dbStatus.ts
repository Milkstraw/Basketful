// Whether the database has answered "paused" yet. A module-level store rather
// than React state because the signal arrives from the QueryClient's cache
// callbacks in App.tsx, which are outside the tree.
import { isProjectPaused } from '@/lib/paused';

let paused = false;
const listeners = new Set<() => void>();

/** Every failed query and mutation passes through here (see App.tsx). */
export function noteError(error: unknown): void {
  if (paused || !isProjectPaused(error)) return;
  paused = true;
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(): boolean {
  return paused;
}

/** Tests only: the flag is one-way in the app, since a restore needs a reload. */
export function resetDbStatus(): void {
  paused = false;
  listeners.clear();
}
