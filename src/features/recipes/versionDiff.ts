// P3-05 "What's different" (PLAN.md 4.6, SHOULD): a pure, structured diff
// between a variant and the original it is based on. Ingredients are matched
// by normalized name (a duplicate name matches in the order it appears);
// steps are matched by position, so a reordered step reads as a changed
// line rather than a detected move, per the spec's own wording ("steps by
// position"). No Supabase calls; plain data in, plain data out.
import type { Step } from '@/lib/instructions';
import type { IngredientRow } from './api';

export interface DiffInput {
  title: string;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  notes: string | null;
  ingredients: IngredientRow[];
  instructions: Step[];
}

export type ChangeStatus = 'added' | 'removed' | 'changed' | 'unchanged';

export interface FieldChange<T> {
  before: T;
  after: T;
}

export interface IngredientChange {
  status: ChangeStatus;
  before: IngredientRow | null;
  after: IngredientRow | null;
}

export interface StepChange {
  position: number;
  status: ChangeStatus;
  before: Step | null;
  after: Step | null;
}

export interface VersionDiff {
  title: FieldChange<string> | null;
  servings: FieldChange<number | null> | null;
  prepMinutes: FieldChange<number | null> | null;
  cookMinutes: FieldChange<number | null> | null;
  notes: FieldChange<string | null> | null;
  ingredients: IngredientChange[];
  instructions: StepChange[];
  /** Total "n changes": scalar fields that differ, plus non-unchanged rows. */
  count: number;
}

const norm = (name: string) => name.trim().toLowerCase();

function fieldChange<T>(before: T, after: T): FieldChange<T> | null {
  return before === after ? null : { before, after };
}

const sameIngredient = (a: IngredientRow, b: IngredientRow): boolean =>
  a.quantity === b.quantity &&
  a.quantity_max === b.quantity_max &&
  a.unit === b.unit &&
  a.raw_text === b.raw_text &&
  a.prep_note === b.prep_note &&
  a.is_optional === b.is_optional &&
  a.section === b.section;

/** Ingredients matched by normalized name; a name present in both is one row, not an add+remove. */
function diffIngredients(before: IngredientRow[], after: IngredientRow[]): IngredientChange[] {
  const remaining = new Map<string, IngredientRow[]>();
  for (const row of before) {
    const key = norm(row.name);
    const bucket = remaining.get(key);
    if (bucket) bucket.push(row);
    else remaining.set(key, [row]);
  }

  const changes: IngredientChange[] = [];
  for (const row of after) {
    const bucket = remaining.get(norm(row.name));
    const match = bucket?.shift();
    changes.push(
      match
        ? {
            status: sameIngredient(match, row) ? 'unchanged' : 'changed',
            before: match,
            after: row,
          }
        : { status: 'added', before: null, after: row },
    );
  }
  for (const bucket of remaining.values()) {
    for (const row of bucket) changes.push({ status: 'removed', before: row, after: null });
  }
  return changes;
}

const sameStep = (a: Step, b: Step): boolean =>
  a.text === b.text && (a.section ?? null) === (b.section ?? null);

/** Steps matched by position: an insert or removal in the middle shifts every step after it. */
function diffSteps(before: Step[], after: Step[]): StepChange[] {
  const length = Math.max(before.length, after.length);
  const changes: StepChange[] = [];
  for (let i = 0; i < length; i++) {
    const b = before[i] ?? null;
    const a = after[i] ?? null;
    const status: ChangeStatus = !b
      ? 'added'
      : !a
        ? 'removed'
        : sameStep(b, a)
          ? 'unchanged'
          : 'changed';
    changes.push({ position: i, status, before: b, after: a });
  }
  return changes;
}

export function diffVersions(original: DiffInput, variant: DiffInput): VersionDiff {
  const title = fieldChange(original.title, variant.title);
  const servings = fieldChange(original.servings, variant.servings);
  const prepMinutes = fieldChange(original.prepMinutes, variant.prepMinutes);
  const cookMinutes = fieldChange(original.cookMinutes, variant.cookMinutes);
  const notes = fieldChange(original.notes, variant.notes);
  const ingredients = diffIngredients(original.ingredients, variant.ingredients);
  const instructions = diffSteps(original.instructions, variant.instructions);

  const count =
    [title, servings, prepMinutes, cookMinutes, notes].filter(Boolean).length +
    ingredients.filter((c) => c.status !== 'unchanged').length +
    instructions.filter((c) => c.status !== 'unchanged').length;

  return { title, servings, prepMinutes, cookMinutes, notes, ingredients, instructions, count };
}
