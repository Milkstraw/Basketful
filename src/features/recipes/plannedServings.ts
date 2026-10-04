// #77: the recipe page's servings. A recipe opens at its own yield. Opened
// from a plan card (?planRecipe=), it opens at that card's servings, a tap
// moves to the next count the plan can hold, and the change saves back to the
// card once the taps settle, so the page, Cook mode and the grocery list
// agree. Spec: docs/specs/77-servings-follow-recipe.md.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { planCardKey, useUpdatePlanRecipe, type PlanCard } from '@/features/plans/api';
import { reportError } from '@/lib/report';
import { servingsFor, servingsMultiplier, stepPlannedServings } from '@/lib/servings';

/** How long the stepper waits for more taps before saving to the plan. */
export const SAVE_DELAY_MS = 600;

export function usePageServings({
  yieldServings,
  card,
  returned,
}: {
  /** What the shown version makes; null when its yield is unknown. */
  yieldServings: number | null;
  /**
   * The plan card the page was opened from, while the page shows the card's
   * version; null when none, it is gone, or another version is on screen.
   */
  card: PlanCard | null;
  /** The servings Cook mode handed back (#80), or null. */
  returned: number | null;
}): { servings: number; step: (delta: 1 | -1) => void } {
  const queryClient = useQueryClient();
  const update = useUpdatePlanRecipe();
  const [wanted, setWanted] = useState<number | null>(null);

  const planned =
    card && yieldServings ? servingsFor(yieldServings, card.servings_multiplier) : null;
  // A plan-linked page shows the plan, where any save from Cook mode went.
  const servings = wanted ?? planned ?? returned ?? yieldServings ?? 1;

  // Read by the handlers below: two taps in one tick both count, and the
  // timer and unmount flush see this render's card, not the first one's.
  const latest = useRef(servings);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = useRef<() => void>(() => {});
  // Saves run one after another, so two lists never regenerate at once.
  const queue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    latest.current = servings;
  }, [servings]);
  useEffect(() => {
    save.current = () => {
      timer.current = null;
      const value = latest.current;
      if (!card || !yieldServings) return;
      const args = {
        id: card.id,
        planId: card.plan_id,
        multiplier: servingsMultiplier(value, yieldServings),
      };
      // mutateAsync, not mutate's callbacks: those are dropped once the page
      // has gone, and a save flushed on the way out must still report failure.
      queue.current = queue.current
        .then(() => update.mutateAsync(args))
        .then(
          () => {
            // The plan has refetched by now. Follow it again, unless another
            // tap came since or the card is gone (a scratch view from here).
            if (latest.current !== value || timer.current) return;
            if (queryClient.getQueryData(planCardKey(card.id))) setWanted(null);
          },
          (error: unknown) => {
            reportError(error, { action: 'update plan servings' });
            toast.error('Could not change the plan. Try again.');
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

  const step = (delta: 1 | -1) => {
    const next =
      card && yieldServings
        ? stepPlannedServings(latest.current, delta, yieldServings)
        : Math.max(1, latest.current + delta);
    if (next === latest.current) return;
    latest.current = next;
    setWanted(next);
    if (!card) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save.current(), SAVE_DELAY_MS);
  };

  return { servings, step };
}
