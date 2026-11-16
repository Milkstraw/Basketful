// #143, docs/specs/143-loading-screen.md. The loading screen is static markup
// in index.html (`#splash`), painted before the bundle arrives. This is what
// takes it down: once the app has rendered for the first time, unless
// something is holding it. AuthGate holds it while the session, the household
// and the profile are still loading, which used to be a blank page.
//
// A browser helper, not pure logic: it owns one DOM node for one page load.
import { useLayoutEffect } from 'react';

let holds = 0;
/** The app has committed once. Before that nothing can dismiss the splash. */
let ready = false;
let dismissed = false;

/** Longer than either exit animation, for a browser that never reports the end. */
const REMOVE_AFTER_MS = 400;

function dismiss() {
  if (dismissed) return;
  dismissed = true;
  const el = document.getElementById('splash');
  if (!el) return;
  // The CSS in index.html fades it from here, and stops it taking taps.
  el.dataset.leaving = '';
  const remove = () => el.remove();
  el.addEventListener('animationend', (event) => {
    if (event.target === el) remove();
  });
  setTimeout(remove, REMOVE_AFTER_MS);
}

// Checked a microtask later: StrictMode unmounts and remounts every effect in
// one synchronous pass, and for that moment nothing holds the splash.
function check() {
  queueMicrotask(() => {
    if (ready && holds === 0) dismiss();
  });
}

/** Keeps the splash up until the returned function is called. */
export function holdSplash(): () => void {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
    check();
  };
}

/** The app's first commit: the splash goes now, or when the last hold does. */
export function splashReady() {
  ready = true;
  check();
}

/** Rendered in place of nothing, by a screen that is not ready to show itself. */
export function SplashHold() {
  useLayoutEffect(() => holdSplash(), []);
  return null;
}

/** Tests only: a fresh page load. */
export function resetSplash() {
  holds = 0;
  ready = false;
  dismissed = false;
}
