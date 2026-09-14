// Four-leaf mark from the mockups: four rounded squares in olive, coral,
// lavender, and yellow. Also the basis for the PWA icon (P0-11).
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none" aria-label="Basketful">
      <rect x="3" y="3" width="8.5" height="8.5" rx="4" fill="var(--color-olive)" />
      <rect x="14.5" y="3" width="8.5" height="8.5" rx="4" fill="var(--color-card-coral)" />
      <rect x="3" y="14.5" width="8.5" height="8.5" rx="4" fill="var(--color-card-lavender)" />
      <rect x="14.5" y="14.5" width="8.5" height="8.5" rx="4" fill="var(--color-card-yellow)" />
    </svg>
  );
}
