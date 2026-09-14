import { expect, test } from 'vitest';
import {
  cardMeta,
  cardServings,
  cardVersion,
  planCounts,
  planRows,
  type Plan,
  type PlanRecipe,
} from './plan';

const original = {
  id: 'v-o',
  kind: 'original' as const,
  scope: 'household' as const,
  scope_user_id: null,
  title: 'Chili',
  servings: 4,
  updated_at: '2026-09-01T00:00:00Z',
};
const ours = {
  ...original,
  id: 'v-ours',
  kind: 'variant' as const,
  title: 'Our chili',
  servings: 6,
};

const card = (over: Partial<PlanRecipe>): PlanRecipe => ({
  id: 'pr',
  recipe_id: 'r',
  version_id: 'v-o',
  servings_multiplier: 1,
  day: null,
  position: 0,
  recipe: { id: 'r', tint: 0, rating: null, versions: [original] },
  ...over,
});

const plan = (recipes: PlanRecipe[], off: number[] = []): Plan => ({
  id: 'p',
  week_start: '2026-09-13',
  status: 'planning',
  generated_at: null,
  days: Array.from({ length: 7 }, (_, day) => ({ day, has_meal: !off.includes(day), note: null })),
  recipes,
});

test('a card shows its stored version, or the original once that variant is gone', () => {
  const both = { id: 'r', tint: 0, rating: null, versions: [original, ours] };
  expect(cardVersion(card({ version_id: 'v-ours', recipe: both }))?.title).toBe('Our chili');
  expect(cardVersion(card({ version_id: null, recipe: both }))?.title).toBe('Chili');
  expect(cardVersion(card({ version_id: 'deleted', recipe: both }))?.title).toBe('Chili');
});

test('servings come from the multiplier and the shown version yield', () => {
  expect(cardServings(card({ servings_multiplier: 1.5 }))).toBe(6);
  expect(
    cardServings(
      card({
        recipe: { id: 'r', tint: 0, rating: null, versions: [{ ...original, servings: null }] },
      }),
    ),
  ).toBeNull();
});

test('card meta names the version only when there is a choice', () => {
  expect(cardMeta(card({}))).toBe('4 servings');
  expect(
    cardMeta(
      card({
        version_id: 'v-ours',
        recipe: { id: 'r', tint: 0, rating: null, versions: [original, ours] },
      }),
    ),
  ).toBe('6 servings · our version');
  expect(cardMeta(card({ servings_multiplier: 0.25 }))).toBe('1 serving');
  expect(
    cardMeta(
      card({
        recipe: { id: 'r', tint: 0, rating: null, versions: [{ ...original, servings: null }] },
      }),
    ),
  ).toBe('1x, yield unknown');
});

test('rows: seven days even without a plan, cards sorted by position, unscheduled apart', () => {
  expect(planRows(null).days.map((d) => [d.day, d.has_meal])).toEqual(
    Array.from({ length: 7 }, (_, i) => [i, true]),
  );
  const rows = planRows(
    plan([
      card({ id: 'b', day: 2, position: 1 }),
      card({ id: 'a', day: 2, position: 0 }),
      card({ id: 'u', day: null, position: 0 }),
    ]),
  );
  expect(rows.days[2]!.recipes.map((r) => r.id)).toEqual(['a', 'b']);
  expect(rows.unscheduled.map((r) => r.id)).toEqual(['u']);
});

test('header counts dinners on meal days and days off', () => {
  const p = plan(
    [
      card({ id: 'a', day: 0 }),
      card({ id: 'b', day: 0, position: 1 }), // a main and a side: one dinner
      card({ id: 'c', day: 3 }),
      card({ id: 'u', day: null }),
    ],
    [2, 5],
  );
  expect(planCounts(p)).toEqual({ dinners: 2, daysOff: 2 });
  expect(planCounts(null)).toEqual({ dinners: 0, daysOff: 0 });
});
