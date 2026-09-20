import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { RecipeForm, type FormAction } from './RecipeForm';

vi.mock('./api', () => ({
  useTagVocabulary: () => ({ data: [] }),
  useAliasIndex: () => ({ data: undefined }),
  useCreateTag: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('./detailApi', () => ({ usePlanDefaults: () => ({ data: undefined }) }));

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
