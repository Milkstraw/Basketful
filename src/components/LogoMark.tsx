// The app icon (spec 12 "PWA identity"): a white basket on an olive rounded
// square. The same PNG the manifest and home screen use, so the mark matches
// everywhere; 192 px stays sharp at 44 px on a 3x screen.
export function LogoMark({ size = 26 }: { size?: number }) {
  return <img src="/icons/icon-192.png" width={size} height={size} alt="Basketful" />;
}

// Top bar only: the same basket as an olive outline, no square, so it sits as
// lightly as the Lucide icons beside it. 36 px fills the 44 px bar.
export function BasketMark({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-olive)"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Basketful"
    >
      <path d="M4 10h16" />
      <path d="M5 10l1.6 8.4A2 2 0 0 0 8.6 20h6.8a2 2 0 0 0 2-1.6L19 10" />
      <path d="M8.5 10 12 4l3.5 6" />
      <path d="M10 14v3M14 14v3" />
    </svg>
  );
}
