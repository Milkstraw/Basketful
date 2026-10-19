// #133 "Everything's cooked": closes out the week's cooking. Every card on the
// week is listed in plan order; the ones whose recipe has no thumbs yet start
// ticked to move to next week. A card that moves asks whether its ingredients
// go on the list again; left off, next week's list skips them.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cardVersion, startsTicked, type PlanRecipe } from './plan';

export type CookedMove = { plan_recipe_id: string; add_ingredients: boolean };

export function CookedSheet({
  open,
  onOpenChange,
  cards,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The week's cards in plan order: the nights, then Unscheduled. */
  cards: PlanRecipe[];
  pending: boolean;
  onConfirm: (moves: CookedMove[]) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[92dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>Everything&apos;s cooked?</SheetTitle>
          <SheetDescription>
            Tick any meal you did not get to and it moves to next week. The rest count as cooked.
          </SheetDescription>
        </SheetHeader>
        {/* Remounted on open so the ticks start from the ratings each time. */}
        {open && <CookedForm cards={cards} pending={pending} onConfirm={onConfirm} />}
      </SheetContent>
    </Sheet>
  );
}

function CookedForm({
  cards,
  pending,
  onConfirm,
}: {
  cards: PlanRecipe[];
  pending: boolean;
  onConfirm: (moves: CookedMove[]) => void;
}) {
  const [moving, setMoving] = useState(() => new Set(cards.filter(startsTicked).map((c) => c.id)));
  const [addAgain, setAddAgain] = useState(() => new Set<string>());
  const toggle = (set: Set<string>, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };

  // From the cards on screen, so a card the other phone removed is not counted.
  const moves = cards
    .filter((c) => moving.has(c.id))
    .map((c) => ({ plan_recipe_id: c.id, add_ingredients: addAgain.has(c.id) }));

  return (
    <>
      <ul className="flex flex-col divide-y divide-ink/8" aria-label="Meals this week">
        {cards.map((card) => {
          const title = cardVersion(card)?.title ?? 'Recipe';
          const moves = moving.has(card.id);
          return (
            <li key={card.id} className="flex flex-col py-1">
              <label className="flex min-h-12 items-center gap-3">
                <Checkbox
                  checked={moves}
                  onCheckedChange={(on) => setMoving((s) => toggle(s, card.id, on === true))}
                  aria-label={`Move ${title} to next week`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-row font-semibold">{title}</span>
                  <span className="text-[13px] text-muted">
                    {moves ? 'Moves to next week' : 'Cooked'}
                  </span>
                </span>
              </label>
              {moves && (
                <label className="flex min-h-12 items-center gap-3 pl-10 text-[14px]">
                  <Checkbox
                    checked={addAgain.has(card.id)}
                    onCheckedChange={(on) => setAddAgain((s) => toggle(s, card.id, on === true))}
                    aria-label={`Add the ingredients for ${title} to the list again`}
                  />
                  Add its ingredients to the list again
                </label>
              )}
            </li>
          );
        })}
      </ul>
      <Button className="w-full" disabled={pending} onClick={() => onConfirm(moves)}>
        {moves.length ? `Done, move ${moves.length} to next week` : 'Done'}
      </Button>
    </>
  );
}
