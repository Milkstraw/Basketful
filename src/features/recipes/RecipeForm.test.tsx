import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { IngredientRow } from './api';
import { RecipeForm, type FormAction } from './RecipeForm';

vi.mock('./api', () => ({
  useTagVocabulary: () => ({ data: [] }),
  useAliasIndex: () => ({ data: undefined }),
  useCreateTag: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('./detailApi', () => ({ usePlanDefaults: () => ({ data: undefined }) }));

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
