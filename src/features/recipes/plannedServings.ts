// #77: the recipe page's servings. A recipe opens at its own yield. Opened
// from a plan card (?planRecipe=), it opens at that card's servings, and a
// change saves back to the card once the taps settle, so the page, Cook mode
// and the grocery list agree. Spec: docs/specs/77-servings-follow-recipe.md.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { planCardKey, useUpdatePlanRecipe, type PlanCard } from '@/features/plans/api';
import { reportError } from '@/lib/report';
import { servingsMultiplier } from '@/lib/servings';

/** How long the stepper waits for more taps before saving to the plan. */
export const SAVE_DELAY_MS = 600;

export function usePageServings({
  yieldServings,
  card,
  returned,
}: {
  /** What the shown version makes; null when its yield is unknown. */
  yieldServings: number | null;
  /** The plan card the page was opened from; null when none, or it is gone. */
  card: PlanCard | null;
  /** The servings Cook mode handed back (#80), or null. */
  returned: number | null;
}): { servings: number; step: (delta: number) => void } {
  const queryClient = useQueryClient();
  const update = useUpdatePlanRecipe();
  const [wanted, setWanted] = useState<number | null>(null);

  const planned =
    card && yieldServings ? Math.round(yieldServings * card.servings_multiplier * 100) / 100 : null;
  // A plan-linked page shows the plan, where any save from Cook mode went.
  const servings = wanted ?? planned ?? returned ?? yieldServings ?? 1;

  // Read by the handlers below: two taps in one tick both count, and the
  // timer and unmount flush see this render's card, not the first one's.
  const latest = useRef(servings);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = servings;
  }, [servings]);
  useEffect(() => {
    save.current = () => {
      timer.current = null;
      const value = latest.current;
      if (!card || !yieldServings) return;
      update.mutate(
        {
          id: card.id,
          planId: card.plan_id,
          multiplier: servingsMultiplier(value, yieldServings),
        },
        {
          // The plan refetch has run by now. Show what the plan holds (the
          // multiplier is rounded to a quarter), unless another tap came since
          // or the card is gone, which leaves the page as a scratch view.
          onSuccess: () => {
            if (latest.current !== value || timer.current) return;
            if (queryClient.getQueryData(planCardKey(card.id))) setWanted(null);
          },
          onError: (error) => {
            reportError(error, { action: 'update plan servings' });
            toast.error('Could not change the plan. Try again.');
          },
        },
      );
    };
  });
  // Leaving the page (Back, Cook mode) saves a change still waiting.
  useEffect(() => {
    const pending = timer;
    const flush = save;
    return () => {
      if (!pending.current) return;
      clearTimeout(pending.current);
      flush.current();
    };
  }, []);

  const step = (delta: number) => {
    const next = Math.max(1, latest.current + delta);
    latest.current = next;
    setWanted(next);
    if (!card) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save.current(), SAVE_DELAY_MS);
  };

  return { servings, step };
}
