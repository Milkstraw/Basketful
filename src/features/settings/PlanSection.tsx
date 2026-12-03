// #146: Settings > Plan. The plan, what a free household has used, and what
// premium adds. Payments are a later issue, so premium is not on sale yet.
import { Check } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { LIMITS, PREMIUM_ADDS, isFree, usageLine } from '@/lib/plan';
import { cn } from '@/lib/utils';
import { useHouseholdPlan } from './planApi';

export function PlanSection() {
  const plan = useHouseholdPlan();
  const data = plan.data;

  return (
    <section id="plan" className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Plan</h2>
      {plan.isPending ? (
        <Skeleton className="h-24" />
      ) : !data ? (
        <p className="text-row text-muted">Your plan could not be loaded.</p>
      ) : !isFree(data) ? (
        <p className="text-row">
          <b className="font-bold">Premium.</b> No limits on recipes, imports, stores, or members.
        </p>
      ) : (
        <>
          <p className="text-row">
            <b className="font-bold">Free.</b>
          </p>
          <ul className="flex flex-col gap-2">
            {LIMITS.map(({ key, noun, note }) => {
              const full = data.usage[key] >= data.limits[key];
              return (
                <li key={key} className="flex flex-col">
                  <span className={cn('text-row', full && 'font-bold')}>
                    {usageLine(data, key, noun)}
                  </span>
                  {note && <span className="text-[13px] text-muted">{note}</span>}
                </li>
              );
            })}
          </ul>
          <h3 className="mt-2 text-row font-bold">Premium adds</h3>
          <ul className="flex flex-col gap-1.5">
            {PREMIUM_ADDS.map((line) => (
              <li key={line} className="flex items-start gap-2 text-row">
                <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
                {line}
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-muted">Premium is not on sale yet.</p>
        </>
      )}
    </section>
  );
}
