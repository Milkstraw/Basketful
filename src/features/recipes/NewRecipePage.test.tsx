import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import { NewRecipePage } from './NewRecipePage';

const tables: Record<string, unknown[]> = {
  tags: [
    { id: 't-mexican', family: 'cuisine', slug: 'mexican', label: 'Mexican', synonyms: ['taco'] },
    { id: 't-tacos', family: 'dish_type', slug: 'tacos', label: 'Tacos', synonyms: ['taco'] },
    { id: 't-grill', family: 'dish_type', slug: 'grill', label: 'Grill', synonyms: ['grilled'] },
    { id: 't-soup', family: 'dish_type', slug: 'soup', label: 'Soup', synonyms: ['soup'] },
    { id: 't-chicken', family: 'protein', slug: 'chicken', label: 'Chicken', synonyms: [] },
    { id: 't-df', family: 'diet', slug: 'dairy-free', label: 'Dairy-free', synonyms: [] },
  ],
  ingredient_catalog: [{ canonical_name: 'chicken thigh', aliases: ['chicken thighs'] }],
};

const rpc = vi.fn();
const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: toastError } }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => {
        const result = Promise.resolve({ data: tables[table], error: null });
        return Object.assign(result, { order: () => result });
      },
    }),
    rpc: (...args: unknown[]) => rpc(...args),
  },
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({
    data: [{ recipe_id: 'r1', version_id: 'v1', version_updated_at: 'now' }],
    error: null,
  });
});

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/recipes/new']}>
        <Routes>
          <Route path="/recipes/new" element={<NewRecipePage />} />
          <Route path="/recipes/:id" element={<h1>Detail</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

test('saving creates the recipe, ingredients, and tags in one RPC call', async () => {
  renderPage();
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Grilled Chicken Tacos' } });
  fireEvent.change(screen.getByLabelText('Servings'), { target: { value: '4' } });
  fireEvent.change(screen.getByLabelText('Cook min'), { target: { value: '20' } });
  const ingredients = screen.getByLabelText('Ingredients');
  fireEvent.change(ingredients, {
    target: { value: '1 lb chicken thighs, diced\nOptional: sour cream' },
  });
  fireEvent.blur(ingredients);
  fireEvent.change(screen.getByLabelText('Instructions'), {
    target: { value: 'Grill the chicken.\nWarm the tortillas.' },
  });

  // The parsed preview appears and can be corrected inline.
  const unit = await screen.findByLabelText('Unit for 1 lb chicken thighs, diced');
  expect((unit as HTMLInputElement).value).toBe('lb');

  // Detected tags are on; remove Grill, add Soup.
  const grill = await screen.findByRole('button', { name: 'Grill' });
  expect(grill.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(grill);
  fireEvent.click(screen.getByRole('button', { name: 'Soup' }));

  fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }));
  await screen.findByRole('heading', { name: 'Detail' });

  expect(rpc).toHaveBeenCalledTimes(1);
  const [fn, args] = rpc.mock.calls[0]!;
  expect(fn).toBe('save_recipe_version');
  expect(args).toMatchObject({
    p_kind: 'original',
    p_household_id: 'h1',
    p_version: {
      title: 'Grilled Chicken Tacos',
      servings: 4,
      prep_minutes: null,
      cook_minutes: 20,
      instructions: [{ text: 'Grill the chicken.' }, { text: 'Warm the tortillas.' }],
      notes: null,
    },
  });
  expect(args.p_ingredients).toMatchObject([
    { position: 0, quantity: 1, unit: 'lb', name: 'chicken thigh', prep_note: 'diced' },
    { position: 1, name: 'sour cream', is_optional: true },
  ]);
  expect(args.p_tags).toEqual(
    expect.arrayContaining([
      { tag_id: 't-mexican', source: 'auto', is_suppressed: false },
      { tag_id: 't-chicken', source: 'auto', is_suppressed: false },
      { tag_id: 't-grill', source: 'auto', is_suppressed: true },
      { tag_id: 't-soup', source: 'user', is_suppressed: false },
    ]),
  );
  // Sour cream is dairy, so Dairy-free is not detected.
  expect(args.p_tags.map((t: { tag_id: string }) => t.tag_id)).not.toContain('t-df');
});

test('a failed save stays on the form and shows a message for its code', async () => {
  rpc.mockResolvedValue({ data: null, error: Object.assign(new Error('boom'), { code: 'P0002' }) });
  renderPage();
  const save = screen.getByRole('button', { name: 'Save recipe' });
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Toast' } });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fireEvent.click(save);
  await waitFor(() => expect(rpc).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save recipe' })).toBeTruthy());
  expect(screen.queryByRole('heading', { name: 'Detail' })).toBeNull();
  expect(toastError).toHaveBeenCalledWith('This recipe no longer exists.', expect.anything());
});
