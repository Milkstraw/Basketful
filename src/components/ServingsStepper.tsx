// Spec 12 "Stepper": a tinted pill holding two 32 px white circles and the
// number, each circle inside a 48 px tap target.
import { Minus, Plus } from 'lucide-react';

export function ServingsStepper({
  value,
  onStep,
}: {
  value: number;
  /** Called with -1 or +1; the caller clamps and uses a functional update. */
  onStep: (delta: 1 | -1) => void;
}) {
  return (
    <div className="flex items-center gap-1 rounded-[22px] bg-card-sage py-1 pr-1 pl-4 text-[14px] font-medium">
      <span className="mr-1">Servings</span>
      <button
        type="button"
        aria-label="Fewer servings"
        disabled={value <= 1}
        onClick={() => onStep(-1)}
        className="grid size-12 place-items-center disabled:opacity-40"
      >
        <span className="grid size-8 place-items-center rounded-full bg-surface">
          <Minus className="size-4" />
        </span>
      </button>
      <span aria-live="polite" className="min-w-5 text-center text-[16px] font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        aria-label="More servings"
        onClick={() => onStep(1)}
        className="grid size-12 place-items-center"
      >
        <span className="grid size-8 place-items-center rounded-full bg-surface">
          <Plus className="size-4" />
        </span>
      </button>
    </div>
  );
}
