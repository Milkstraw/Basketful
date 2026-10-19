import { describe, expect, test } from 'vitest';
import { END } from './move';
import {
  cardLink,
  cardMeta,
  cardServings,
  cardVersion,
  dayTakesRecipe,
  listOutOfDate,
  resolveDrop,
  planImagePaths,
  planLines,
  planCounts,
  planRows,
  plannedFor,
  startsTicked,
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
  ingredients_bought: false,
  recipe: { id: 'r', tint: 0, rating: null, image_path: null, versions: [original] },
  ...over,
});

const plan = (recipes: PlanRecipe[], off: number[] = []): Plan => ({
  id: 'p',
  week_start: '2026-09-13',
  status: 'planning',
  generated_at: null,
  cooked_at: null,
  days: Array.from({ length: 7 }, (_, day) => ({ day, has_meal: !off.includes(day), note: null })),
  recipes,
});

test('a card shows its stored version, or the original once that variant is gone', () => {
  const both = { id: 'r', tint: 0, rating: null, image_path: null, versions: [original, ours] };
  expect(cardVersion(card({ version_id: 'v-ours', recipe: both }))?.title).toBe('Our chili');
  expect(cardVersion(card({ version_id: null, recipe: both }))?.title).toBe('Chili');
  expect(cardVersion(card({ version_id: 'deleted', recipe: both }))?.title).toBe('Chili');
});

test('servings come from the multiplier and the shown version yield', () => {
  expect(cardServings(card({ servings_multiplier: 1.5 }))).toBe(6);
  expect(
    cardServings(
      card({
        recipe: {
          id: 'r',
          tint: 0,
          rating: null,
          image_path: null,
          versions: [{ ...original, servings: null }],
        },
      }),
    ),
  ).toBeNull();
});

// #77: the recipe page needs the card, not just the recipe, to show and save its servings.
test("a card links to its recipe on the card's version, naming the card", () => {
  expect(cardLink(card({ id: 'pr-thu' }))).toBe('/recipes/r?version=v-o&planRecipe=pr-thu');
  // No stored version (or a deleted variant) opens on the original, the version the list used.
  const both = { id: 'r', tint: 0, rating: null, image_path: null, versions: [ours, original] };
  expect(cardLink(card({ version_id: null, recipe: both }))).toBe(
    '/recipes/r?version=v-o&planRecipe=pr',
  );
});

test('planned for names the day, or Unscheduled', () => {
  expect(plannedFor('2026-10-04', 1)).toBe('Planned for Mon 5');
  expect(plannedFor('2026-10-04', null)).toBe('Planned for Unscheduled');
});

test('card meta names the version only when there is a choice', () => {
  expect(cardMeta(card({}))).toBe('4 servings');
  expect(
    cardMeta(
      card({
        version_id: 'v-ours',
        recipe: { id: 'r', tint: 0, rating: null, image_path: null, versions: [original, ours] },
      }),
    ),
  ).toBe('6 servings · our version');
  expect(cardMeta(card({ servings_multiplier: 0.25 }))).toBe('1 serving');
  expect(
    cardMeta(
      card({
        recipe: {
          id: 'r',
          tint: 0,
          rating: null,
          image_path: null,
          versions: [{ ...original, servings: null }],
        },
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

test('the list is out of date only when a used version was saved after generation', () => {
  const p = plan([card({ day: 0 })]);
  expect(listOutOfDate(p)).toBe(false); // never generated
  expect(listOutOfDate({ ...p, generated_at: '2026-09-02T00:00:00Z' })).toBe(false);
  expect(listOutOfDate({ ...p, generated_at: '2026-08-31T00:00:00Z' })).toBe(true);
  // #133: a carried-over card with its food bought is not on the list at all.
  const bought = plan([card({ day: 0, ingredients_bought: true })]);
  expect(listOutOfDate({ ...bought, generated_at: '2026-08-31T00:00:00Z' })).toBe(false);
});

test('plan lines: card version or the original, plan order, scaled by the card, bought cards left out', () => {
  const ingredient = (name: string, position: number) => ({
    position,
    raw_text: `1 ${name}`,
    quantity: 1,
    quantity_max: null,
    unit: null,
    name,
    is_optional: false,
  });
  const versions = [
    { ...original, ingredients: [ingredient('beans', 1), ingredient('onion', 0)] },
    { ...ours, ingredients: [ingredient('beef', 0)] },
  ];
  const lines = planLines([
    {
      recipe_id: 'u',
      version_id: 'v-ours',
      servings_multiplier: 1,
      day: null,
      position: 0,
      ingredients_bought: false,
      recipe: { versions },
    },
    {
      recipe_id: 'r',
      version_id: 'gone',
      servings_multiplier: 2,
      day: 3,
      position: 0,
      ingredients_bought: false,
      recipe: { versions },
    },
    // #133: carried over with its ingredients already bought, so it adds nothing.
    {
      recipe_id: 'b',
      version_id: 'v-o',
      servings_multiplier: 1,
      day: 1,
      position: 0,
      ingredients_bought: true,
      recipe: { versions },
    },
  ]);
  expect(lines.map((l) => [l.recipe_id, l.title, l.name, l.multiplier])).toEqual([
    ['r', 'Chili', 'onion', 2],
    ['r', 'Chili', 'beans', 2],
    ['u', 'Our chili', 'beef', 1],
  ]);
  expect(lines[0]).toMatchObject({ version_id: 'v-o', raw_text: '1 onion' });
});

test('one meal a day: a day takes a card only with a meal on and nothing on it yet', () => {
  const { days } = planRows(plan([card({ id: 'a', day: 1 })], [2]));
  expect(dayTakesRecipe(days[0]!)).toBe(true); // free meal day
  expect(dayTakesRecipe(days[1]!)).toBe(false); // already has its meal
  expect(dayTakesRecipe(days[1]!, 'a')).toBe(true); // and that meal is the card moving
  expect(dayTakesRecipe(days[2]!)).toBe(false); // no meal that night
});

test("the week's photos are collected once each for signing", () => {
  const withPhoto = (id: string, image_path: string | null) =>
    card({ id, recipe: { id: 'r', tint: 0, rating: null, image_path, versions: [original] } });
  expect(
    planImagePaths(
      plan([withPhoto('a', 'h/1.jpg'), withPhoto('b', 'h/1.jpg'), withPhoto('c', null)]),
    ),
  ).toEqual(['h/1.jpg']);
  expect(planImagePaths(null)).toEqual([]);
});

describe('resolveDrop', () => {
  // Tuesday (2) has a card, Wednesday (3) is free, Friday (5) is off, and one
  // card waits in Unscheduled.
  const rows = () =>
    planRows(plan([card({ id: 'tue', day: 2 }), card({ id: 'free', day: null })], [5]));

  test('an empty night takes the card at the top', () => {
    expect(resolveDrop(rows(), 'free', 3)).toEqual({
      kind: 'move',
      id: 'free',
      day: 3,
      index: 0,
      turnDayOn: false,
    });
  });

  test('a night that is off takes the card and turns on', () => {
    expect(resolveDrop(rows(), 'tue', 5)).toEqual({
      kind: 'move',
      id: 'tue',
      day: 5,
      index: 0,
      turnDayOn: true,
    });
  });

  test('a night that already has its meal trades places', () => {
    expect(resolveDrop(rows(), 'free', 2)).toEqual({ kind: 'swap', a: 'free', b: 'tue' });
  });

  test('the tray takes the card at the end', () => {
    expect(resolveDrop(rows(), 'tue', null)).toEqual({
      kind: 'move',
      id: 'tue',
      day: null,
      index: END,
      turnDayOn: false,
    });
  });

  test('a card dropped where it already is does nothing', () => {
    expect(resolveDrop(rows(), 'tue', 2)).toBeNull();
    expect(resolveDrop(rows(), 'free', null)).toBeNull();
    expect(resolveDrop(rows(), 'gone', 3)).toBeNull();
  });
});

test('everything cooked: a card starts ticked to move only when its recipe has no thumbs', () => {
  const rated = (rating: 'up' | 'down' | null) =>
    card({ recipe: { id: 'r', tint: 0, rating, image_path: null, versions: [original] } });
  expect(startsTicked(rated(null))).toBe(true);
  expect(startsTicked(rated('up'))).toBe(false);
  expect(startsTicked(rated('down'))).toBe(false);
});
