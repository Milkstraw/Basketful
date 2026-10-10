import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { buildAliasIndex, type AliasIndex } from '@/lib/ingredients/normalize';
import type { IngredientRow } from './api';
import { RecipeForm, type FormAction } from './RecipeForm';

const catalog = vi.hoisted(() => ({ aliases: undefined as AliasIndex | undefined }));

vi.mock('./api', () => ({
  useTagVocabulary: () => ({ data: [] }),
  useAliasIndex: () => ({ data: catalog.aliases }),
  useCreateTag: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('./detailApi', () => ({ usePlanDefaults: () => ({ data: undefined }) }));
vi.mock('@/features/settings/catalogApi', () => ({ useCatalog: () => ({ data: undefined }) }));

const row = (name: string): IngredientRow => ({
  position: 0,
  section: null,
  raw_text: name || 'blank',
  quantity: null,
  quantity_max: null,
  unit: null,
  name,
  prep_note: null,
  is_optional: false,
});
Element.prototype.scrollIntoView = vi.fn();

const TWO: FormAction[] = [
  { id: 'original', label: 'Update original' },
  { id: 'variant', label: 'Save as our version' },
];

function renderForm(props: Partial<React.ComponentProps<typeof RecipeForm>> = {}) {
  const onSubmit = vi.fn();
  render(<RecipeForm initial={{ title: 'Soup' }} onSubmit={onSubmit} {...props} />);
  return onSubmit;
}
const before = (a: HTMLElement, b: HTMLElement) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

test('one action renders in the top bar and not at the bottom', () => {
  renderForm();
  const save = screen.getAllByRole('button', { name: 'Save recipe' });
  expect(save).toHaveLength(1);
  expect(before(save[0]!, screen.getByLabelText('Title'))).toBe(true);
});

test('two actions: primary on top, both at the bottom, each running its own action', () => {
  const onSubmit = renderForm({ actions: TWO });
  const updates = screen.getAllByRole('button', { name: 'Update original' });
  const ours = screen.getAllByRole('button', { name: 'Save as our version' });
  expect(updates).toHaveLength(2);
  expect(ours).toHaveLength(1);
  expect(before(updates[0]!, screen.getByLabelText('Title'))).toBe(true);
  expect(before(screen.getByLabelText('Title'), updates[1]!)).toBe(true);
  fireEvent.click(updates[0]!);
  fireEvent.click(updates[1]!);
  fireEvent.click(ours[0]!);
  expect(onSubmit.mock.calls.map((c) => c[1])).toEqual(['original', 'original', 'variant']);
});

test('pending disables both copies of the primary action', () => {
  renderForm({ actions: TWO, pending: true });
  const saving = screen.getAllByRole('button', { name: 'Saving…' });
  expect(saving.length).toBeGreaterThanOrEqual(2);
  for (const b of saving) expect((b as HTMLButtonElement).disabled).toBe(true);
});

const title = () => screen.getByLabelText('Title') as HTMLInputElement;
const ingredients = () => screen.getByLabelText('Ingredients');

test('a blank title blocks the save, marks the field, names the problem and focuses it', () => {
  const onSubmit = renderForm({ initial: {} });
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  expect(onSubmit).not.toHaveBeenCalled();
  expect(title().getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('Give the recipe a title.')).toBeTruthy();
  expect(document.activeElement).toBe(title());
});

test('a blank ingredient name blocks the save and marks that row', () => {
  const onSubmit = renderForm();
  fireEvent.change(ingredients(), { target: { value: '2 cups flour' } });
  fireEvent.blur(ingredients());
  fireEvent.change(screen.getByLabelText('Name for 2 cups flour'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  expect(onSubmit).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Name for 2 cups flour').getAttribute('aria-invalid')).toBe('true');
  expect(screen.getByText('This ingredient needs a name.')).toBeTruthy();
});

test('a row with a name and no quantity or unit saves', () => {
  const onSubmit = renderForm();
  fireEvent.change(ingredients(), { target: { value: 'Salt' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit.mock.calls[0]![0].ingredients[0]).toMatchObject({
    name: 'Salt',
    quantity: null,
    unit: null,
  });
});

// #83: the catalog folds sizes away for the grocery list through aliases. The
// recipe is not the list: what it said is what it keeps.
describe('saving a size or packaging name', () => {
  const save = (text: string) => {
    catalog.aliases = buildAliasIndex([
      { canonical_name: 'carrot', aliases: ['medium carrot'] },
      { canonical_name: 'cilantro', aliases: ['small bunch cilantro'] },
      { canonical_name: 'egg', aliases: ['large egg', 'eggs'] },
      { canonical_name: 'green onion', aliases: ['scallion'] },
    ]);
    const onSubmit = renderForm();
    fireEvent.change(ingredients(), { target: { value: text } });
    fireEvent.blur(ingredients());
    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
    catalog.aliases = undefined;
    return (onSubmit.mock.calls[0]![0].ingredients as IngredientRow[]).map((r) => r.name);
  };

  test('keeps its size, whatever the catalog says', () => {
    expect(save('4 medium carrots\n1 small bunch cilantro\n2 large eggs')).toEqual([
      'medium carrot',
      'small bunch cilantro',
      'large egg',
    ]);
  });

  test('a plain name still takes its catalog name', () => {
    expect(save('2 eggs\n3 scallions')).toEqual(['egg', 'green onion']);
  });
});

// #121: the amount box takes a fraction or a decimal as it is typed.
describe('typing an amount into a row', () => {
  const typeAmount = (...steps: string[]) => {
    const onSubmit = renderForm();
    fireEvent.change(ingredients(), { target: { value: 'black pepper' } });
    fireEvent.blur(ingredients());
    const box = screen.getByLabelText('Quantity for black pepper') as HTMLInputElement;
    fireEvent.focus(box);
    const seen = steps.map((value) => {
      fireEvent.change(box, { target: { value } });
      return box.value;
    });
    fireEvent.blur(box);
    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
    const [saved] = onSubmit.mock.calls[0]![0].ingredients as IngredientRow[];
    return { seen, shown: box.value, saved: saved!.quantity };
  };

  test('"1/2" keeps each keystroke, shows ½ once left, and saves 0.5', () => {
    expect(typeAmount('1', '1/', '1/2')).toEqual({
      seen: ['1', '1/', '1/2'],
      shown: '½',
      saved: 0.5,
    });
  });

  test('"1.5" keeps its point and saves 1.5', () => {
    expect(typeAmount('1', '1.', '1.5')).toEqual({
      seen: ['1', '1.', '1.5'],
      shown: '1 ½',
      saved: 1.5,
    });
  });

  test('text that is no amount goes back to the last amount', () => {
    expect(typeAmount('2', '2x')).toMatchObject({ shown: '2', saved: 2 });
  });

  test('an emptied box clears the amount', () => {
    expect(typeAmount('2', '')).toMatchObject({ shown: '', saved: null });
  });

  test('a metric decimal shows as itself, and stays itself when the box is touched', () => {
    const onSubmit = renderForm();
    fireEvent.change(ingredients(), { target: { value: '1.2 kg flour' } });
    fireEvent.blur(ingredients());
    const box = screen.getByLabelText('Quantity for 1.2 kg flour') as HTMLInputElement;
    expect(box.value).toBe('1.2');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '1.' } });
    fireEvent.change(box, { target: { value: '1.2' } });
    fireEvent.blur(box);
    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
    expect((onSubmit.mock.calls[0]![0].ingredients as IngredientRow[])[0]!.quantity).toBe(1.2);
  });
});

test('with two problems the title is the one focused', () => {
  renderForm({ initial: { ingredientRows: [row('')] } });
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  expect(document.activeElement).toBe(title());
  expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(2);
});

test('fixing a marked field clears its mark without another submit', () => {
  renderForm({ initial: {} });
  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  fireEvent.change(title(), { target: { value: 'Soup' } });
  expect(title().getAttribute('aria-invalid')).toBe('false');
  expect(screen.queryByText('Give the recipe a title.')).toBeNull();
});

// #84: ingredients the steps never mention, and names that look broken.
describe('the check note', () => {
  const lines = (...l: string[]) => ({ ingredientLines: l });
  const steps = [{ text: 'Brown the beef.' }, { text: 'Serve.' }];
  const note = () => screen.queryByRole('status')?.textContent ?? null;

  test('two or more ingredients no step mentions are named', () => {
    renderForm({
      initial: {
        title: 'Tacos',
        ...lines('1 lb beef', '1 cup sour cream', '2 tsp dill'),
        instructions: steps,
      },
    });
    expect(note()).toBe(
      "2 ingredients aren't in any step: sour cream, dill. Check their names before saving.",
    );
  });

  test('one, or none, says nothing', () => {
    renderForm({ initial: { title: 'Tacos', ...lines('1 lb beef', 'salt'), instructions: steps } });
    expect(note()).toBeNull();
  });

  // Today's parser reads these lines cleanly; broken names come from rows saved
  // before the fix, which the edit screen hands the form as rows.
  const saved = (...names: string[]) => ({ ingredientRows: names.map(row) });

  test('a broken name is named even when it is the only problem', () => {
    renderForm({
      initial: { title: 'Tacos', ...saved('beef', 'tomatoes ('), instructions: steps },
    });
    expect(note()).toBe('Looks broken: tomatoes (. Fix the name before saving.');
  });

  test('a recipe with no steps gets no unmatched note, but broken names are flagged', () => {
    renderForm({
      initial: { title: 'Pizza', ...saved('flour', 'salt', 'egg', 'each garlic powder') },
    });
    expect(note()).toBe('Looks broken: each garlic powder. Fix the name before saving.');
  });

  test('editing a name in the preview updates the note', () => {
    renderForm({
      initial: { title: 'Tacos', ...lines('1 lb beef', 'tomatoes ('), instructions: steps },
    });
    expect(note()).toContain('Looks broken: tomatoes (');
    fireEvent.change(screen.getByLabelText('Name for tomatoes ('), {
      target: { value: 'tomatoes' },
    });
    expect(note()).toBeNull();
  });

  test('editing the steps updates the note', () => {
    renderForm({
      initial: {
        title: 'Tacos',
        ...lines('1 lb beef', '1 cup sour cream', '2 tsp dill'),
        instructions: steps,
      },
    });
    expect(note()).toContain("2 ingredients aren't in any step");
    fireEvent.change(screen.getByLabelText('Instructions'), {
      target: { value: 'Brown the beef.\nTop with sour cream and dill.' },
    });
    expect(note()).toBeNull();
  });
});
