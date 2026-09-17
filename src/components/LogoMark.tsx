// The app icon (spec 12 "PWA identity"): a white basket on an olive rounded
// square. The same PNG the manifest and home screen use, so the mark matches
// everywhere; 192 px stays sharp at 44 px on a 3x screen.
export function LogoMark({ size = 26 }: { size?: number }) {
  return <img src="/icons/icon-192.png" width={size} height={size} alt="Basketful" />;
}
