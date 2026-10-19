import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { planRows, type Plan, type PlanRecipe } from './plan';
import { RearrangeSheet } from './RearrangeSheet';

const version = {
  id: 'v-o',
  kind: 'original' as const,
  scope: 'household' as const,
  scope_user_id: null,
  title: 'Weeknight Chili',
  servings: 4,
  updated_at: '2026-09-01T00:00:00Z',
};
const card = (over: Partial<PlanRecipe> & { title?: string }): PlanRecipe => ({
  id: 'pr1',
  recipe_id: 'r1',
  version_id: 'v-o',
  servings_multiplier: 1,
  day: 2,
  position: 0,
  ingredients_bought: false,
  recipe: {
    id: 'r1',
    tint: 1,
    rating: null,
    image_path: null,
    versions: [{ ...version, title: over.title ?? version.title }],
  },
  ...over,
});

// Tuesday (2) has the chili, Friday (5) is off, and the tacos wait in the tray.
const plan = (): Plan => ({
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
  recipes: [
    card({}),
    card({ id: 'pr2', recipe_id: 'r2', day: null, position: 0, title: 'Fish Tacos' }),
  ],
});

const onDrop = vi.fn();

function open(rows = planRows(plan())) {
  render(
    <RearrangeSheet
      open
      onOpenChange={() => {}}
      week="2026-09-13"
      rows={rows}
      thumbs={undefined}
      onDrop={onDrop}
    />,
  );
}

beforeEach(() => onDrop.mockReset());
afterEach(cleanup);

test('every night is a slot, an off night says so, and the tray holds the rest', () => {
  open();
  const nights = within(screen.getByRole('list', { name: 'Nights' })).getAllByRole('listitem');
  expect(nights.map((n) => n.getAttribute('aria-label'))).toEqual([
    'SUN 13',
    'MON 14',
    'TUE 15',
    'WED 16',
    'THU 17',
    'FRI 18',
    'SAT 19',
  ]);
  expect(within(nights[2]!).getByRole('button', { name: 'Weeknight Chili' })).toBeTruthy();
  expect(within(nights[5]!).getByText('Eating out')).toBeTruthy();
  expect(
    within(screen.getByRole('region', { name: 'Unscheduled' })).getByRole('button', {
      name: 'Fish Tacos',
    }),
  ).toBeTruthy();
});

test('tap a meal, then tap a free night: it moves there', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Fish Tacos' }));
  expect(screen.getByRole('status', { name: 'Meal in hand' }).textContent).toContain(
    'Fish Tacos in hand',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Put it on WED 16' }));
  expect(onDrop).toHaveBeenCalledWith({
    kind: 'move',
    id: 'pr2',
    day: 3,
    index: 0,
    turnDayOn: false,
  });
});

test('tapping a night that is off puts the meal there and turns the night on', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Fish Tacos' }));
  fireEvent.click(screen.getByRole('button', { name: 'Put it on FRI 18, turning the night on' }));
  expect(onDrop).toHaveBeenCalledWith({
    kind: 'move',
    id: 'pr2',
    day: 5,
    index: 0,
    turnDayOn: true,
  });
});

test('tapping a night that already has its meal trades the two', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Fish Tacos' }));
  fireEvent.click(screen.getByRole('button', { name: 'Weeknight Chili' }));
  expect(onDrop).toHaveBeenCalledWith({ kind: 'swap', a: 'pr2', b: 'pr1' });
});

test('tapping the meal in hand a second time puts it back down', () => {
  open();
  const tacos = screen.getByRole('button', { name: 'Fish Tacos' });
  fireEvent.click(tacos);
  expect(tacos.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(tacos);
  expect(tacos.getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByRole('status', { name: 'Meal in hand' }).textContent).toBe('');
  expect(onDrop).not.toHaveBeenCalled();
});

test('a night is a target only once a meal is in hand', () => {
  open();
  expect(screen.queryByRole('button', { name: 'Put it on WED 16' })).toBeNull();
});
