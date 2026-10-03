// #84: Recipes to check in Settings. The list logic is in recipesToCheck.test.ts;
// this is the section: closed to begin with, the empty state, a row's text and link.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RecipesToCheckSection } from './RecipesToCheckSection';
import type { RecipeWithVersions } from './recipesToCheck';

const state = vi.hoisted(() => ({
  recipes: [] as unknown[],
  /** Every `enabled` the section asked the recipes query for, in order. */
  enabledBy: [] as boolean[],
  /** What the catalog query answers once opened. */
  catalog: { data: [] as unknown[] | undefined, isPending: false, fetchStatus: 'idle' },
}));

vi.mock('./recipesToCheckApi', () => ({
  useRecipesForCheck: (_h: string | undefined, enabled: boolean) => {
    state.enabledBy.push(enabled);
    return enabled
      ? { data: state.recipes, isPending: false, isError: false }
      : { data: undefined, isPending: true, isError: false };
  },
}));
vi.mock('./catalogApi', () => ({
  useCatalog: (_h: string | undefined, enabled = true) =>
    enabled ? state.catalog : { data: undefined, isPending: true, fetchStatus: 'idle' },
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useSession: () => ({ user: { id: 'me' } }),
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' } }),
}));

const rows = (...n: string[]) => n.map((name, position) => ({ position, name, raw_text: name }));
const recipe = (
  id: string,
  title: string,
  over: Partial<RecipeWithVersions['versions'][number]> = {},
): RecipeWithVersions => ({
  id,
  versions: [
    {
      id: `${id}-v`,
      kind: 'original',
      scope: 'household',
      scope_user_id: null,
      title,
      instructions: [{ text: 'Brown the beef.' }],
      is_locked: false,
      ingredients: rows('beef'),
      ...over,
    },
  ],
});

beforeEach(() => {
  state.enabledBy = [];
  state.recipes = [];
  state.catalog = { data: [], isPending: false, fetchStatus: 'idle' };
});
afterEach(cleanup);

const open = () => fireEvent.click(screen.getByRole('button', { expanded: false }));
const renderSection = () =>
  render(
    <MemoryRouter>
      <RecipesToCheckSection />
    </MemoryRouter>,
  );

test('closed to begin with, and nothing is fetched until it is opened', () => {
  renderSection();
  expect(screen.getByText('Recipes to check')).toBeTruthy();
  expect(screen.queryByRole('list', { name: 'Recipes to check' })).toBeNull();
  expect(state.enabledBy.every((e) => e === false)).toBe(true);
  open();
  expect(state.enabledBy.at(-1)).toBe(true);
});

test('says "Nothing to check." when no recipe needs a look', () => {
  state.recipes = [recipe('r1', 'Beef')];
  renderSection();
  open();
  // The summary and the body both say it.
  expect(screen.getAllByText('Nothing to check.').length).toBeGreaterThanOrEqual(1);
  expect(screen.queryByRole('list', { name: 'Recipes to check' })).toBeNull();
});

test('lists each recipe with its counts, linking to its edit screen', () => {
  state.recipes = [
    recipe('r1', 'Old School Beef Taco', {
      is_locked: true,
      ingredients: rows('beef', 'tomatoes (', 'each cumin powder', 'sour cream'),
    }),
    recipe('r2', 'Beef', {}),
    recipe('r3', 'Pumpkin Syrup', { ingredients: rows('beef', 'pumpkin puree (100% pumpkin') }),
  ];
  renderSection();
  open();
  const list = screen.getByRole('list', { name: 'Recipes to check' });
  const items = Array.from(list.querySelectorAll('li'));
  expect(items.map((li) => li.querySelector('a')!.textContent)).toEqual([
    'Old School Beef Taco3 not in any step · 2 names look brokenImported before a parser fix: edit and save as your version, or re-import it.',
    'Pumpkin Syrup1 name looks broken',
  ]);
  expect(items[0]!.querySelector('a')!.getAttribute('href')).toBe('/recipes/r1/edit?version=r1-v');
  expect(screen.getByText('2 recipes')).toBeTruthy();
});

test('only a locked original gets the parser-fix line', () => {
  state.recipes = [recipe('r1', 'Edited', { ingredients: rows('beef', 'tomatoes (') })];
  renderSection();
  open();
  expect(screen.queryByText(/Imported before a parser fix/)).toBeNull();
});

test('a catalog that failed to load does not turn into "Nothing to check."', () => {
  state.catalog = { data: undefined, isPending: false, fetchStatus: 'idle' };
  state.recipes = [recipe('r1', 'Edited', { ingredients: rows('beef', 'tomatoes (') })];
  renderSection();
  open();
  expect(screen.getByRole('list', { name: 'Recipes to check' })).toBeTruthy();
  expect(screen.queryByText('Nothing to check.')).toBeNull();
});
