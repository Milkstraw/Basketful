import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Plan, PlanRecipe } from './plan';
import { PlanPage, PlanRedirect } from './PlanPage';

const mutations = vi.hoisted(() => ({
  setDay: vi.fn(),
  copy: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  update: vi.fn(),
  rate: vi.fn(),
  move: vi.fn(),
  swap: vi.fn(),
  generate: vi.fn(),
  cook: vi.fn(),
}));
const state = vi.hoisted(() => ({ plan: null as unknown, status: null as string | null }));

vi.mock('./api', () => ({
  WEEK_NOT_EMPTY: 'BF409',
  usePlan: () => ({ data: state.plan, isPending: false, isError: false }),
  useSetPlanDay: () => ({ mutate: mutations.setDay, isPending: false }),
  useCopyLastWeek: () => ({ mutate: mutations.copy, isPending: false }),
  useFinishCooking: () => ({ mutate: mutations.cook, isPending: false }),
  useRemovePlanRecipe: () => ({ mutate: mutations.remove }),
  useRestorePlanRecipe: () => ({ mutate: mutations.restore }),
  useUpdatePlanRecipe: () => ({ mutate: mutations.update, isPending: false }),
  useSetRating: () => ({ mutate: mutations.rate }),
  useMovePlanRecipe: () => ({ mutate: mutations.move }),
  useSwapPlanRecipes: () => ({ mutate: mutations.swap }),
}));
vi.mock('./listApi', () => ({
  useGenerateList: () => ({ mutate: mutations.generate, isPending: false }),
}));
vi.mock('@/features/recipes/detailApi', () => ({
  usePlanDefaults: () => ({ data: { weekStartDow: 0 }, isPending: false }),
}));
vi.mock('@/features/auth/AuthProvider', () => ({
  useHousehold: () => ({ data: { household_id: 'h1', role: 'owner' }, isPending: false }),
}));
vi.mock('@/features/recipes/libraryApi', () => ({
  useSignedImageUrls: (paths: string[]) => ({
    data: new Map(paths.map((path) => [path, `https://signed/${path}`])),
  }),
}));

const version = {
  id: 'v-o',
  kind: 'original' as const,
  scope: 'household' as const,
  scope_user_id: null,
  title: 'Weeknight Chili',
  servings: 4,
  updated_at: '2026-09-01T00:00:00Z',
};
const card = (over: Partial<PlanRecipe>): PlanRecipe => ({
  id: 'pr1',
  recipe_id: 'r1',
  version_id: 'v-o',
  servings_multiplier: 1.5,
  day: 2,
  position: 0,
  ingredients_bought: false,
  recipe: { id: 'r1', tint: 1, rating: null, image_path: null, versions: [version] },
  ...over,
});

function Where() {
  return <p data-testid="where">{useLocation().pathname + useLocation().search}</p>;
}

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/plan" element={<PlanRedirect />} />
        <Route path="/plan/:weekStart" element={<PlanPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 8, 16, 12), toFake: ['Date'] }); // Wed Sep 16
  Object.values(mutations).forEach((m) => m.mockReset());
  state.status = null;
  state.plan = {
    id: 'p1',
    week_start: '2026-09-13',
    status: 'planning',
    generated_at: null,
    cooked_at: null,
    days: Array.from({ length: 7 }, (_, day) => ({
      day,
      has_meal: day !== 5,
      note: day === 5 ? 'Eating out' : null,
    })),
    recipes: [card({}), card({ id: 'pr2', recipe_id: 'r2', day: null, position: 0 })],
  } satisfies Plan;
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

test('/plan opens the week containing today, finished or not', () => {
  // The done rule is gone: docs/specs/FIX-open-on-current-week.md.
  renderAt('/plan');
  expect(screen.getAllByTestId('where').at(-1)!.textContent).toBe('/plan/2026-09-13');
  cleanup();
  state.status = 'done';
  renderAt('/plan');
  expect(screen.getAllByTestId('where').at(-1)!.textContent).toBe('/plan/2026-09-13');
});

test('seven day rows from the week start with header counts, off day note, and Unscheduled', () => {
  renderAt('/plan/2026-09-13');
  expect(screen.getByText('This week · Sep 13 – 19 · 1 night off')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1 dinner planned');
  const days = within(screen.getByRole('list', { name: 'Days' })).getAllByRole('listitem');
  expect(days.map((d) => d.getAttribute('aria-label'))).toEqual([
    'SUN 13',
    'MON 14',
    'TUE 15',
    'WED 16',
    'THU 17',
    'FRI 18',
    'SAT 19',
  ]);
  expect(within(days[2]!).getByText('Weeknight Chili')).toBeTruthy();
  expect(within(days[2]!).getByText('6 servings')).toBeTruthy();
  expect(within(days[5]!).getByText('Eating out')).toBeTruthy();
  expect(within(days[5]!).getByRole('switch').getAttribute('aria-checked')).toBe('false');
  expect(
    within(screen.getByRole('region', { name: 'Unscheduled' })).getByText('Weeknight Chili'),
  ).toBeTruthy();
});

test('toggling a day off sends the day; a passed day asks how it was', () => {
  renderAt('/plan/2026-09-13');
  const tuesday = screen.getByRole('listitem', { name: 'TUE 15' });
  fireEvent.click(within(tuesday).getByRole('switch'));
  expect(mutations.setDay).toHaveBeenCalledWith(
    { day: 2, hasMeal: false, note: null },
    expect.anything(),
  );
  fireEvent.click(within(tuesday).getByRole('button', { name: 'Would make again' }));
  expect(mutations.rate).toHaveBeenCalledWith({ recipeId: 'r1', rating: 'up' }, expect.anything());
  // Today and Unscheduled cards have no thumbs.
  expect(
    within(screen.getByRole('region', { name: 'Unscheduled' })).queryByText('How was it?'),
  ).toBeNull();
});

test('a day "+" opens the add screen for that day', () => {
  renderAt('/plan/2026-09-13');
  fireEvent.click(screen.getByRole('button', { name: 'Add a recipe to THU 17' }));
  expect(screen.getAllByTestId('where').at(-1)!.textContent).toBe('/plan/2026-09-13/add/4');
});

test('an empty week offers Copy last week', () => {
  (state.plan as Plan).recipes = [];
  renderAt('/plan/2026-09-13');
  fireEvent.click(screen.getByRole('button', { name: 'Copy last week' }));
  expect(mutations.copy).toHaveBeenCalled();
});

test('changing servings from the card stores the derived multiplier', () => {
  renderAt('/plan/2026-09-13');
  fireEvent.pointerDown(screen.getAllByRole('button', { name: 'Weeknight Chili actions' })[0]!, {
    button: 0,
    ctrlKey: false,
  });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Servings and version' }));
  fireEvent.click(screen.getByRole('button', { name: 'More servings' })); // 7 of a recipe making 4
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(mutations.update).toHaveBeenCalledWith(
    { id: 'pr1', planId: 'p1', multiplier: 1.75, versionId: undefined },
    expect.anything(),
  );
});

const openMenu = (name: string, nth = 0) =>
  fireEvent.pointerDown(screen.getAllByRole('button', { name })[nth]!, {
    button: 0,
    ctrlKey: false,
  });

test('menu fallback: up and down step a list of more than one; Move to picks a night', () => {
  (state.plan as Plan).recipes.push(card({ id: 'pr3', recipe_id: 'r3', day: 2, position: 1 }));
  renderAt('/plan/2026-09-13');
  openMenu('Weeknight Chili actions');
  expect(screen.getByRole('menuitem', { name: 'Move up' }).getAttribute('aria-disabled')).toBe(
    'true',
  );
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move down' }));
  expect(mutations.move).toHaveBeenCalledWith(
    { id: 'pr1', day: 2, index: 1, turnDayOn: false },
    expect.anything(),
  );

  openMenu('Weeknight Chili actions');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move to…' }));
  fireEvent.click(screen.getByRole('button', { name: 'THU 17' }));
  expect(mutations.move).toHaveBeenLastCalledWith(
    { id: 'pr1', day: 4, index: 0, turnDayOn: false },
    expect.anything(),
  );
});

test('a single card on a day has no up or down to step through', () => {
  renderAt('/plan/2026-09-13');
  openMenu('Weeknight Chili actions');
  expect(screen.queryByRole('menuitem', { name: 'Move up' })).toBeNull();
  expect(screen.queryByRole('menuitem', { name: 'Move down' })).toBeNull();
});

test('Move to a night that is off turns it on; a night with a meal trades places', () => {
  renderAt('/plan/2026-09-13');
  openMenu('Weeknight Chili actions', 1); // the Unscheduled card
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move to…' }));
  fireEvent.click(screen.getByRole('button', { name: 'FRI 18, turns the night on' }));
  expect(mutations.move).toHaveBeenCalledWith(
    { id: 'pr2', day: 5, index: 0, turnDayOn: true },
    expect.anything(),
  );

  openMenu('Weeknight Chili actions', 1);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Move to…' }));
  fireEvent.click(screen.getByRole('button', { name: 'TUE 15, swap with Weeknight Chili' }));
  expect(mutations.swap).toHaveBeenCalledWith({ a: 'pr2', b: 'pr1' }, expect.anything());
});

test('a card with a photo shows it inside the link to the recipe, and nothing drags', () => {
  (state.plan as Plan).recipes = [
    card({
      recipe: { id: 'r1', tint: 1, rating: null, image_path: 'h1/r1.jpg', versions: [version] },
    }),
  ];
  renderAt('/plan/2026-09-13');
  const link = screen.getByRole('link', { name: /Weeknight Chili/ });
  expect(link.querySelector('img')?.getAttribute('src')).toBe('https://signed/h1/r1.jpg');
  // #77: the link names the card, so the recipe page shows and edits its servings.
  expect(link.getAttribute('href')).toBe('/recipes/r1?version=v-o&planRecipe=pr1');
  expect(screen.queryByRole('button', { name: /^Drag / })).toBeNull();
});

test("the card menu's Open recipe names the card too", () => {
  (state.plan as Plan).recipes = [card({})];
  renderAt('/plan/2026-09-13');
  openMenu('Weeknight Chili actions');
  expect(screen.getByRole('menuitem', { name: 'Open recipe' }).getAttribute('href')).toBe(
    '/recipes/r1?version=v-o&planRecipe=pr1',
  );
});

test('Rearrange opens the sheet that holds the week', () => {
  renderAt('/plan/2026-09-13');
  fireEvent.click(screen.getByRole('button', { name: 'Rearrange' }));
  expect(screen.getByRole('heading', { name: 'Rearrange the week' })).toBeTruthy();
  expect(screen.getByRole('list', { name: 'Nights' })).toBeTruthy();
});

test('one meal a day: a filled day drops its "+"', () => {
  renderAt('/plan/2026-09-13');
  expect(screen.queryByRole('button', { name: 'Add a recipe to TUE 15' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Add a recipe to THU 17' })).toBeTruthy();
});

// #133: shopping is finished from the list; the plan closes out the cooking.
test('the plan has no Finish shopping button', () => {
  (state.plan as Plan).generated_at = '2026-09-02T00:00:00Z';
  renderAt('/plan/2026-09-13');
  expect(screen.queryByRole('button', { name: 'Finish shopping' })).toBeNull();
});

test("Everything's cooked pre-ticks unrated meals and sends the chosen moves", () => {
  const plan = state.plan as Plan;
  // Chili is rated, the Unscheduled card is not.
  plan.recipes[0]!.recipe = { ...plan.recipes[0]!.recipe, rating: 'up' };
  renderAt('/plan/2026-09-13');
  fireEvent.click(screen.getByRole('button', { name: "Everything's cooked" }));

  const sheet = screen.getByRole('dialog');
  // Plan order: Tuesday's card, then the Unscheduled one.
  const [chili, tray] = within(sheet).getAllByRole('checkbox', { name: /^Move .* to next week$/ });
  expect(chili!.getAttribute('aria-checked')).toBe('false');
  expect(tray!.getAttribute('aria-checked')).toBe('true');
  // "Add again" shows only for a card that moves, and starts off.
  const again = within(sheet).getAllByRole('checkbox', { name: /^Add the ingredients for/ });
  expect(again).toHaveLength(1);
  expect(again[0]!.getAttribute('aria-checked')).toBe('false');

  fireEvent.click(chili!);
  // The first card now moves too, so its "add again" comes first.
  fireEvent.click(within(sheet).getAllByRole('checkbox', { name: /^Add the ingredients for/ })[0]!);
  fireEvent.click(within(sheet).getByRole('button', { name: 'Done, move 2 to next week' }));
  expect(mutations.cook).toHaveBeenCalledWith(
    {
      planId: 'p1',
      moves: [
        { plan_recipe_id: 'pr1', add_ingredients: true },
        { plan_recipe_id: 'pr2', add_ingredients: false },
      ],
    },
    expect.anything(),
  );
});

test("Everything's cooked goes once the week is cooked", () => {
  (state.plan as Plan).cooked_at = '2026-09-20T00:00:00Z';
  renderAt('/plan/2026-09-13');
  expect(screen.queryByRole('button', { name: "Everything's cooked" })).toBeNull();
  expect(screen.getByText("Everything's cooked.")).toBeTruthy();
});

test('a carried-over card says its ingredients were already bought', () => {
  (state.plan as Plan).recipes[1]!.ingredients_bought = true;
  renderAt('/plan/2026-09-13');
  expect(screen.getAllByText('Ingredients already bought')).toHaveLength(1);
});

// The Shop tab opens the week it judges active, which is not always the week
// being looked at, so the plan needs its own way through to its own list.
test("the top bar opens this week's list, whichever week is on screen", () => {
  renderAt('/plan/2026-09-20');
  fireEvent.click(screen.getByRole('button', { name: "This week's list" }));
  expect(screen.getAllByTestId('where')[0]!.textContent).toBe('/plan/2026-09-20/shop');
});

test('Generate list, then Regenerate with a warning once a used version changed', () => {
  renderAt('/plan/2026-09-13');
  fireEvent.click(screen.getByRole('button', { name: 'Generate list' }));
  expect(mutations.generate).toHaveBeenCalledWith('p1', expect.anything());
  cleanup();

  (state.plan as Plan).generated_at = '2026-09-02T00:00:00Z';
  renderAt('/plan/2026-09-13');
  expect(screen.getByRole('button', { name: 'Regenerate list' })).toBeTruthy();
  expect(screen.queryByText('List is out of date')).toBeNull();
  cleanup();

  (state.plan as Plan).generated_at = '2026-08-31T00:00:00Z';
  renderAt('/plan/2026-09-13');
  expect(screen.getByText('List is out of date')).toBeTruthy();
});

// #97: the day note is this sheet's only job, so it keeps its field focused.
test('the day note sheet opens with its field focused, ready to type', () => {
  renderAt('/plan/2026-09-13');
  fireEvent.click(screen.getByRole('button', { name: /note: Eating out$/ }));
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Note' }));
});
