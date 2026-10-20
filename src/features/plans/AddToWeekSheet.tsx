// P2-03: "Add to this week" → pick this or next week, then a day or
// Unscheduled (spec 4.5). Off days, and days that already have their one
// meal, are shown but cannot take a recipe.
import { useState } from 'react';
import { Moon } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { weekStart as weekStartOf } from '@/lib/servings';
import { usePlan } from './api';
import { cardVersion, dayTakesRecipe, planRows } from './plan';
import { addDays, dayLabel, weekRangeLabel } from './weeks';

export function AddToWeekSheet({
  open,
  onOpenChange,
  householdId,
  weekStartDow,
  servings,
  pending,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  householdId: string | undefined;
  weekStartDow: number;
  /** Null for a recipe of unknown yield, which is added as written. */
  servings: number | null;
  pending: boolean;
  onPick: (weekStart: string, day: number | null) => void;
}) {
  const thisWeek = weekStartOf(new Date(), weekStartDow);
  const [next, setNext] = useState(false);
  const week = next ? addDays(thisWeek, 7) : thisWeek;
  const plan = usePlan(open ? householdId : undefined, week);
  const { days } = planRows(plan.data ?? null);

  const option = 'flex min-h-12 items-center gap-3 rounded-[18px] px-4 text-left text-row';
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>Add to {next ? 'next week' : 'this week'}</SheetTitle>
          <SheetDescription>
            {weekRangeLabel(week)}
            {servings !== null && ` · ${servings} servings`}
          </SheetDescription>
        </SheetHeader>
        <div
          role="radiogroup"
          aria-label="Week"
          className="flex gap-1.5 self-start rounded-full bg-bg-top p-[5px]"
        >
          {[false, true].map((isNext) => (
            <button
              key={String(isNext)}
              type="button"
              role="radio"
              aria-checked={next === isNext}
              onClick={() => setNext(isNext)}
              className={cn(
                'min-h-11 rounded-full px-[18px] text-[14px] font-medium',
                next === isNext ? 'bg-ink text-surface' : 'text-muted',
              )}
            >
              {isNext ? 'Next week' : 'This week'}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          {days.map((d) => {
            const { weekday, date } = dayLabel(week, d.day);
            const taken = d.recipes.map((r) => cardVersion(r)?.title ?? 'Recipe').join(', ');
            return (
              <button
                key={d.day}
                type="button"
                aria-label={
                  d.has_meal && taken ? `${weekday} ${date}, taken by ${taken}` : undefined
                }
                disabled={pending || !dayTakesRecipe(d) || plan.isPending}
                onClick={() => onPick(week, d.day)}
                className={cn(option, 'bg-bg-top disabled:opacity-60')}
              >
                <span className="w-18 shrink-0 font-semibold whitespace-nowrap">
                  {weekday} {date}
                </span>
                <span className="grow truncate text-[13px] text-muted">
                  {d.has_meal ? (
                    taken
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <Moon className="size-4" /> {d.note || 'No meal'}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            disabled={pending}
            onClick={() => onPick(week, null)}
            className={cn(option, 'border-[1.5px] border-dashed border-sand')}
          >
            Unscheduled
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
