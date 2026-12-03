import { useLayoutEffect } from 'react';
import { holdSplash } from './splash';

/**
 * Rendered in place of nothing, by a screen that is not ready to show itself
 * (#143): the loading screen from index.html stays up for as long as this is
 * mounted.
 */
export function SplashHold() {
  useLayoutEffect(() => holdSplash(), []);
  return null;
}
