// #74: what the step lists need from the matcher: the hook that runs it and the
// text of one line. The components that draw them are in StepIngredients.tsx.
import { useMemo } from 'react';
import { useCatalog } from '@/features/settings/catalogApi';
import type { Step } from '@/lib/instructions';
import { matchStepIngredients, type StepMatches } from '@/lib/ingredients/stepMatch';
import { formatAmount } from '@/lib/units';
import type { IngredientRow } from './api';

/** A stable empty list, so the matcher is not re-run for a recipe with no steps. */
export const NO_STEPS: Step[] = [];

/**
 * Which ingredients each step uses, or null until the ingredients (and, for
 * Spices and aliases, the household catalog) are in. The catalog failing to load
 * only costs the catalog's help, not the lists.
 */
export function useStepMatches(
  steps: Step[],
  rows: IngredientRow[] | undefined,
  householdId: string | undefined,
): StepMatches | null {
  const catalog = useCatalog(householdId);
  // Wait only while it is really fetching: offline it is paused, and the lists
  // should still show, with the recipe's own names alone.
  const waiting = catalog.isPending && catalog.fetchStatus === 'fetching';
  return useMemo(
    () => (rows && !waiting ? matchStepIngredients(steps, rows, catalog.data ?? []) : null),
    [steps, rows, waiting, catalog.data],
  );
}

/** "2 cloves garlic", or just "garlic" when the card gives no amount. */
export function itemText(
  item: { index: number; label: string; showAmount?: boolean },
  rows: IngredientRow[],
  multiplier: number,
): string {
  const row = rows[item.index];
  const amount =
    item.showAmount !== false && row && (row.quantity ?? 0) > 0
      ? formatAmount(row.quantity, row.quantity_max, row.unit, multiplier)
      : '';
  return amount ? `${amount} ${item.label}` : item.label;
}
