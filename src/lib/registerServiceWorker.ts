// P3-01: registers public/sw.js for the app shell. Never in dev — a stale
// cached shell is exactly the kind of thing that "breaks local work" the
// task calls out, and Vite's own dev server already does this job better.
export function registerServiceWorker(isDev: boolean = import.meta.env.DEV): void {
  if (isDev) return;
  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.error('service worker registration failed', error);
    });
  });
}
