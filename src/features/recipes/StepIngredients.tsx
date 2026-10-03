// #74: the ingredients a step uses, under the step, and "Also needed" after the
// last one. The matching is src/lib/ingredients/stepMatch.ts; this file only
// reads its answer. Shared by the recipe page and Cook mode.
import type { StepIngredient, StepMatches } from '@/lib/ingredients/stepMatch';
import type { IngredientRow } from './api';
import { itemText } from './stepLists';

export function StepIngredientList({
  items,
  rows,
  multiplier,
  className,
}: {
  items: StepIngredient[] | undefined;
  rows: IngredientRow[];
  multiplier: number;
  className?: string;
}) {
  if (!items?.length) return null;
  return (
    <ul
      aria-label="Ingredients for this step"
      className={className ?? 'mt-1.5 flex flex-col gap-0.5 text-[14px] text-muted'}
    >
      {items.map((item) => (
        <li key={item.index}>{itemText(item, rows, multiplier)}</li>
      ))}
    </ul>
  );
}

/** The ingredients no step uses or mentions, with their amounts. */
export function AlsoNeeded({
  matches,
  rows,
  multiplier,
  className,
}: {
  matches: StepMatches | null;
  rows: IngredientRow[];
  multiplier: number;
  className?: string;
}) {
  if (!matches?.alsoNeeded.length) return null;
  return (
    <p className={className ?? 'text-[14px] text-muted'}>
      <span className="font-semibold">Also needed:</span>{' '}
      {matches.alsoNeeded.map((item) => itemText(item, rows, multiplier)).join(', ')}
    </p>
  );
}
