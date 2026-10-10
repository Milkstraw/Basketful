// Spec 12's switch, shared by the plan's day toggles and Settings.
import { cn } from '@/lib/utils';

export function Switch({
  on,
  label,
  disabled,
  onChange,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  // Spec 12: 40 x 24 switch, olive on, sand off, inside a 48 px tap target.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="grid size-12 shrink-0 place-items-center disabled:opacity-50"
    >
      <span
        className={cn(
          'relative h-6 w-10 rounded-full transition-colors',
          on ? 'bg-olive' : 'bg-sand',
        )}
      >
        <span
          className={cn(
            'absolute top-[3px] size-[18px] rounded-full bg-surface transition-[left]',
            on ? 'left-[19px]' : 'left-[3px]',
          )}
        />
      </span>
    </button>
  );
}
