import { describe, expect, test } from 'vitest';
import type { IngredientRow } from './api';
import { diffVersions, type DiffInput } from './versionDiff';

const row = (over: Partial<IngredientRow>): IngredientRow => ({
  position: 0,
  section: null,
  raw_text: '',
  quantity: null,
  quantity_max: null,
  unit: null,
  name: '',
  prep_note: null,
  is_optional: false,
  ...over,
});

function recipe(over: Partial<DiffInput> = {}): DiffInput {
  return {
    title: 'Grilled Tacos',
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 20,
    notes: null,
    ingredients: [
      row({
        position: 0,
        name: 'chicken thigh',
        quantity: 1,
        unit: 'lb',
        raw_text: '1 lb chicken',
      }),
      row({ position: 1, name: 'tortilla', quantity: 8, raw_text: '8 tortillas' }),
    ],
    instructions: [{ text: 'Marinate the chicken.' }, { text: 'Grill.' }, { text: 'Serve warm.' }],
    ...over,
  };
}

test('identical versions: zero changes, no field diffs, every row unchanged', () => {
  const a = recipe();
  const b = recipe();
  const diff = diffVersions(a, b);
  expect(diff.count).toBe(0);
  expect(diff.title).toBeNull();
  expect(diff.servings).toBeNull();
  expect(diff.notes).toBeNull();
  expect(diff.ingredients.every((c) => c.status === 'unchanged')).toBe(true);
  expect(diff.instructions.every((c) => c.status === 'unchanged')).toBe(true);
});

describe('scalar fields', () => {
  test('title, servings, times, notes each count as one change', () => {
    const original = recipe({ notes: null });
    const variant = recipe({
      title: 'Grilled Chicken Tacos',
      servings: 6,
      prepMinutes: 15,
      cookMinutes: 25,
      notes: 'Double the marinade.',
    });
    const diff = diffVersions(original, variant);
    expect(diff.title).toEqual({ before: 'Grilled Tacos', after: 'Grilled Chicken Tacos' });
    expect(diff.servings).toEqual({ before: 4, after: 6 });
    expect(diff.prepMinutes).toEqual({ before: 10, after: 15 });
    expect(diff.cookMinutes).toEqual({ before: 20, after: 25 });
    expect(diff.notes).toEqual({ before: null, after: 'Double the marinade.' });
    expect(diff.count).toBe(5);
  });

  test('unset fields (null vs null) are not a change', () => {
    const original = recipe({ servings: null, notes: null });
    const variant = recipe({ servings: null, notes: null });
    expect(diffVersions(original, variant).count).toBe(0);
  });
});

describe('ingredients', () => {
  test('an added ingredient', () => {
    const original = recipe();
    const variant = recipe({
      ingredients: [
        ...original.ingredients,
        row({ position: 2, name: 'lime', quantity: 1, raw_text: '1 lime' }),
      ],
    });
    const diff = diffVersions(original, variant);
    const added = diff.ingredients.find((c) => c.status === 'added');
    expect(added).toMatchObject({ before: null, after: { name: 'lime' } });
    expect(diff.count).toBe(1);
  });

  test('a removed ingredient', () => {
    const original = recipe();
    const variant = recipe({ ingredients: original.ingredients.slice(0, 1) });
    const diff = diffVersions(original, variant);
    const removed = diff.ingredients.find((c) => c.status === 'removed');
    expect(removed).toMatchObject({ before: { name: 'tortilla' }, after: null });
    expect(diff.count).toBe(1);
  });

  test('a changed ingredient (same name, different amount)', () => {
    const original = recipe();
    const variant = recipe({
      ingredients: [
        row({
          position: 0,
          name: 'chicken thigh',
          quantity: 2,
          unit: 'lb',
          raw_text: '2 lb chicken',
        }),
        original.ingredients[1]!,
      ],
    });
    const diff = diffVersions(original, variant);
    const changed = diff.ingredients.find((c) => c.status === 'changed');
    expect(changed).toMatchObject({
      before: { quantity: 1 },
      after: { quantity: 2 },
    });
    expect(diff.count).toBe(1);
  });

  test('ingredient names are matched case-insensitively and trimmed', () => {
    const original = recipe({
      ingredients: [row({ position: 0, name: 'Chicken Thigh ', quantity: 1, raw_text: 'x' })],
    });
    const variant = recipe({
      ingredients: [row({ position: 0, name: ' chicken thigh', quantity: 1, raw_text: 'x' })],
    });
    expect(diffVersions(original, variant).ingredients).toEqual([
      expect.objectContaining({ status: 'unchanged' }),
    ]);
  });

  test('a duplicate name matches one-to-one in order, not against every occurrence', () => {
    const original = recipe({
      ingredients: [
        row({ position: 0, name: 'egg', quantity: 1, raw_text: '1 egg' }),
        row({ position: 1, name: 'egg', quantity: 2, raw_text: '2 eggs' }),
      ],
    });
    const variant = recipe({
      ingredients: [
        row({ position: 0, name: 'egg', quantity: 1, raw_text: '1 egg' }),
        row({ position: 1, name: 'egg', quantity: 3, raw_text: '3 eggs' }),
      ],
    });
    const diff = diffVersions(original, variant);
    expect(diff.ingredients).toEqual([
      expect.objectContaining({ status: 'unchanged' }),
      expect.objectContaining({ status: 'changed' }),
    ]);
    expect(diff.count).toBe(1);
  });
});

describe('instructions', () => {
  test('reordered steps are changed at each shifted position, not detected as a move', () => {
    const original = recipe();
    // Swap steps 0 and 1; step 2 stays put.
    const variant = recipe({
      instructions: [
        original.instructions[1]!,
        original.instructions[0]!,
        original.instructions[2]!,
      ],
    });
    const diff = diffVersions(original, variant);
    expect(diff.instructions.map((c) => c.status)).toEqual(['changed', 'changed', 'unchanged']);
    expect(diff.count).toBe(2);
  });

  test('a step added at the end', () => {
    const original = recipe();
    const variant = recipe({ instructions: [...original.instructions, { text: 'Garnish.' }] });
    const diff = diffVersions(original, variant);
    expect(diff.instructions.at(-1)).toMatchObject({
      status: 'added',
      after: { text: 'Garnish.' },
    });
    expect(diff.count).toBe(1);
  });

  test('a step removed from the end', () => {
    const original = recipe();
    const variant = recipe({ instructions: original.instructions.slice(0, -1) });
    const diff = diffVersions(original, variant);
    expect(diff.instructions.at(-1)).toMatchObject({
      status: 'removed',
      before: { text: 'Serve warm.' },
    });
    expect(diff.count).toBe(1);
  });

  test('a step whose text changed at the same position', () => {
    const original = recipe();
    const variant = recipe({
      instructions: [
        { text: 'Marinate the chicken overnight.' },
        ...original.instructions.slice(1),
      ],
    });
    const diff = diffVersions(original, variant);
    expect(diff.instructions[0]).toMatchObject({ status: 'changed', position: 0 });
    expect(diff.count).toBe(1);
  });

  test('a section change alone counts as changed', () => {
    const original = recipe({ instructions: [{ text: 'Grill.' }] });
    const variant = recipe({ instructions: [{ section: 'Finish', text: 'Grill.' }] });
    expect(diffVersions(original, variant).instructions[0]).toMatchObject({ status: 'changed' });
  });
});

test('multiple simultaneous changes sum into one count', () => {
  const original = recipe();
  const variant = recipe({
    title: 'New Title',
    ingredients: [...original.ingredients, row({ position: 2, name: 'lime', quantity: 1 })],
    instructions: original.instructions.slice(0, -1),
  });
  const diff = diffVersions(original, variant);
  // title (1) + added ingredient (1) + removed step (1)
  expect(diff.count).toBe(3);
});
