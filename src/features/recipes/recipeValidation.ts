import type { IngredientRow } from './api';

export interface FormErrors {
  title?: string;
  /** Keyed by ingredient row index. */
  rows?: Record<number, string>;
}

/**
 * What must be fixed before a save is sent. Quantity and unit are deliberately
 * not checked: both columns are nullable and "Salt" is a real line.
 */
export function validate(values: { title: string; ingredients: IngredientRow[] }): FormErrors {
  const errors: FormErrors = {};
  if (!values.title.trim()) errors.title = 'Give the recipe a title.';
  const rows: Record<number, string> = {};
  values.ingredients.forEach((row, i) => {
    if (!row.name.trim()) rows[i] = 'This ingredient needs a name.';
  });
  if (Object.keys(rows).length) errors.rows = rows;
  return errors;
}
