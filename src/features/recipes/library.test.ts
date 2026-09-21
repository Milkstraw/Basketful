import { describe, expect, test } from 'vitest';
import {
  cardMeta,
  filterRecipes,
  formatMinutes,
  libraryParams,
  parseLibraryParams,
  sortRecipes,
  toLibraryRecipe,
  toTsQuery,
  type LibraryRecipe,
  type LibraryRow,
  type LibraryState,
} from './library';

const tag = (family: LibraryRecipe['tags'][number]['family'], slug: string) => ({
  family,
  slug,
  label: slug[0]!.toUpperCase() + slug.slice(1),
});

function recipe(over: Partial<LibraryRecipe>): LibraryRecipe {
  return {
    id: 'x',
    title: 'X',
    tint: 0,
    imagePath: null,
    versionId: 'v',
    versionServings: null,
    edited: false,
    tags: [],
    ingredientNames: [],
    totalMinutes: null,
    favorite: false,
    archived: false,
    global: false,
    cookedCount: 0,
    lastCookedAt: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...over,
  };
}

const state = (over: Partial<LibraryState> = {}): LibraryState => ({
  ...parseLibraryParams(new URLSearchParams()),
  ...over,
});

const tacos = recipe({
  id: 'tacos',
  title: 'Grilled Chicken Tacos',
  tags: [tag('cuisine', 'mexican'), tag('dish_type', 'grill'), tag('diet', 'dairy-free')],
  ingredientNames: ['chicken thigh', 'corn tortilla', 'lime'],
  totalMinutes: 35,
  cookedCount: 6,
  lastCookedAt: '2026-08-30',
  createdAt: '2026-03-01',
});
const burger = recipe({
  id: 'burger',
  title: 'Smash Burger',
  tags: [
    tag('cuisine', 'american'),
    tag('dish_type', 'grill'),
    tag('diet', 'dairy-free'),
    tag('diet', 'nut-free'),
  ],
  ingredientNames: ['ground beef', 'cheddar'],
  totalMinutes: 20,
  favorite: true,
  createdAt: '2026-05-01',
});
const soup = recipe({
  id: 'soup',
  title: 'chicken soup',
  tags: [tag('cuisine', 'american'), tag('dish_type', 'soup')],
  ingredientNames: ['chicken breast', 'carrot'],
  cookedCount: 2,
  lastCookedAt: '2026-09-01',
  createdAt: '2026-02-01',
});
const old = recipe({ id: 'old', title: 'Old Stew', archived: true });
const all = [tacos, burger, soup, old];
const ids = (rs: LibraryRecipe[]) => rs.map((r) => r.id);

describe('URL state', () => {
  test('spec example round-trips', () => {
    const params = new URLSearchParams('cuisine=mexican,american&sort=-cooked');
    const parsed = parseLibraryParams(params);
    expect(parsed.tags.cuisine).toEqual(['mexican', 'american']);
    expect(parsed).toMatchObject({ sort: 'cooked', desc: true });
    expect(libraryParams(parsed).toString()).toBe('cuisine=mexican%2Camerican&sort=-cooked');
  });

  test('every field survives the URL', () => {
    const full = state({
      q: 'tomat',
      tags: {
        cuisine: ['thai'],
        dish_type: ['soup', 'bowl'],
        protein: ['chicken'],
        diet: ['vegan'],
      },
      contains: ['chicken thigh'],
      excludes: ['cilantro'],
      favorites: true,
      neverCooked: true,
      archived: true,
      basketful: true,
      sort: 'title',
      desc: false,
    });
    expect(parseLibraryParams(libraryParams(full))).toEqual(full);
  });

  test('defaults: recently added, newest first, clean URL', () => {
    expect(state()).toMatchObject({ sort: 'added', desc: true, archived: false, basketful: false });
    expect(libraryParams(state()).toString()).toBe('');
    expect(parseLibraryParams(new URLSearchParams('sort=bogus'))).toMatchObject({
      sort: 'added',
      desc: true,
    });
  });
});

describe('filterRecipes (spec 4.1)', () => {
  test('Basketful recipes only show under the Basketful filter (?basketful=1)', () => {
    const curated = recipe({ id: 'curated', title: 'Red Lentil Soup', global: true });
    const withCurated = [...all, curated];
    expect(ids(filterRecipes(withCurated, state(), null))).toEqual(['tacos', 'burger', 'soup']);
    const basketful = parseLibraryParams(new URLSearchParams('basketful=1'));
    expect(basketful.basketful).toBe(true);
    expect(libraryParams(basketful).toString()).toBe('basketful=1');
    expect(ids(filterRecipes(withCurated, basketful, null))).toEqual(['curated']);
    // Other filters and search still apply inside the view.
    expect(ids(filterRecipes(withCurated, basketful, new Set(['tacos'])))).toEqual([]);
  });

  test('archived recipes only show in the archived view', () => {
    expect(ids(filterRecipes(all, state(), null))).toEqual(['tacos', 'burger', 'soup']);
    expect(ids(filterRecipes(all, state({ archived: true }), null))).toEqual(['old']);
  });

  test('OR within cuisine, AND across families', () => {
    const s = state({
      tags: { cuisine: ['mexican', 'american'], dish_type: ['grill'], protein: [], diet: [] },
    });
    expect(ids(filterRecipes(all, s, null))).toEqual(['tacos', 'burger']);
  });

  test('AND within diet', () => {
    const s = (diet: string[]) =>
      state({ tags: { cuisine: [], dish_type: [], protein: [], diet } });
    expect(ids(filterRecipes(all, s(['dairy-free']), null))).toEqual(['tacos', 'burger']);
    expect(ids(filterRecipes(all, s(['dairy-free', 'nut-free']), null))).toEqual(['burger']);
  });

  test('spec example: Cuisine in {Mexican, American} AND Dish type in {Grill} AND Diet has Dairy-free', () => {
    const s = state({
      tags: {
        cuisine: ['mexican', 'american'],
        dish_type: ['grill'],
        protein: [],
        diet: ['dairy-free'],
      },
    });
    expect(ids(filterRecipes(all, s, null))).toEqual(['tacos', 'burger']);
  });

  test('ingredient contains and excludes match normalized names by substring', () => {
    expect(ids(filterRecipes(all, state({ contains: ['chicken thigh'] }), null))).toEqual([
      'tacos',
    ]);
    expect(ids(filterRecipes(all, state({ contains: ['Chicken'] }), null))).toEqual([
      'tacos',
      'soup',
    ]);
    expect(ids(filterRecipes(all, state({ excludes: ['chicken'] }), null))).toEqual(['burger']);
  });

  test('flags: favorites only, never cooked', () => {
    expect(ids(filterRecipes(all, state({ favorites: true }), null))).toEqual(['burger']);
    expect(ids(filterRecipes(all, state({ neverCooked: true }), null))).toEqual(['burger']);
  });

  test('search narrows to the server match set, combined with filters', () => {
    const s = state({ tags: { cuisine: ['american'], dish_type: [], protein: [], diet: [] } });
    expect(ids(filterRecipes(all, s, new Set(['tacos', 'soup'])))).toEqual(['soup']);
  });
});

describe('sortRecipes', () => {
  test.each([
    ['title', false, ['soup', 'tacos', 'burger']],
    ['added', true, ['burger', 'tacos', 'soup']],
    ['cooked', true, ['soup', 'tacos', 'burger']],
    ['most', true, ['tacos', 'soup', 'burger']],
    ['time', false, ['burger', 'tacos', 'soup']],
  ] as const)('%s desc=%s', (sort, desc, expected) => {
    expect(ids(sortRecipes([tacos, burger, soup], sort, desc))).toEqual(expected);
  });

  test('missing values sort last in either direction', () => {
    expect(ids(sortRecipes([burger, tacos, soup], 'cooked', false))).toEqual([
      'tacos',
      'soup',
      'burger',
    ]);
    expect(ids(sortRecipes([soup, tacos, burger], 'time', true))).toEqual([
      'tacos',
      'burger',
      'soup',
    ]);
  });
});

test('cardMeta: first two tags, cuisine first, then time', () => {
  expect(cardMeta(tacos)).toBe('Mexican · Grill · 35 min');
  expect(cardMeta(recipe({ totalMinutes: 360 }))).toBe('6 hr');
  expect(formatMinutes(75)).toBe('1 hr 15 min');
});

test('toTsQuery builds prefix terms and drops punctuation', () => {
  expect(toTsQuery('Tomat soup')).toBe('tomat:* & soup:*');
  expect(toTsQuery("chef's jalapeño!")).toBe('chef:* & s:* & jalapeño:*');
  expect(toTsQuery('  & | ! ')).toBeNull();
});

test('toLibraryRecipe resolves the active version and drops suppressed tags', () => {
  const row: LibraryRow = {
    id: 'r1',
    household_id: 'h',
    tint: 3,
    image_path: 'h/r1.jpg',
    is_favorite: false,
    is_archived: false,
    cooked_count: 0,
    last_cooked_at: null,
    created_at: '2026-01-01',
    updated_at: '2026-01-02',
    versions: [
      {
        id: 'o',
        kind: 'original',
        scope: 'household',
        scope_user_id: null,
        title: 'Tacos',
        servings: null,
        prep_minutes: 10,
        cook_minutes: 20,
        ingredients: [{ name: 'beef' }],
      },
      {
        id: 'v',
        kind: 'variant',
        scope: 'household',
        scope_user_id: null,
        title: 'Our Tacos',
        servings: null,
        prep_minutes: null,
        cook_minutes: 15,
        ingredients: [{ name: 'chicken' }],
      },
    ],
    tags: [
      { is_suppressed: false, tag: tag('cuisine', 'mexican') },
      { is_suppressed: true, tag: tag('dish_type', 'grill') },
    ],
  };
  expect(toLibraryRecipe(row, new Map(), 'me')).toMatchObject({
    title: 'Our Tacos',
    edited: true,
    ingredientNames: ['chicken'],
    totalMinutes: 15,
    tags: [{ slug: 'mexican' }],
  });
  expect(toLibraryRecipe(row, new Map([['r1', 'o']]), 'me')).toMatchObject({
    title: 'Tacos',
    totalMinutes: 30,
    global: false,
  });
  expect(toLibraryRecipe({ ...row, household_id: null }, new Map(), 'me')?.global).toBe(true);
});
