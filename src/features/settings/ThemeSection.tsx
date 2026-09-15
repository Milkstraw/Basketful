// P3-02: dark mode override (spec 7, 12). Per-device, not synced (spec 3's
// user_settings has no such column) — see src/lib/theme.ts.
import { useState } from 'react';
import { getStoredTheme, setTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';

const OPTIONS: [ThemePreference, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
];

export function ThemeSection() {
  const [theme, setThemeState] = useState<ThemePreference>(getStoredTheme);

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Appearance</h2>
      <p className="text-row text-muted">
        System follows your phone&rsquo;s setting. This choice stays on this device.
      </p>
      <div
        role="radiogroup"
        aria-label="Appearance"
        className="flex gap-1.5 self-start rounded-full bg-bg-top p-[5px]"
      >
        {OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            onClick={() => {
              setTheme(value);
              setThemeState(value);
            }}
            className={cn(
              'min-h-12 rounded-full px-[18px] text-[14px] font-medium',
              theme === value ? 'bg-ink text-surface' : 'text-muted',
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
