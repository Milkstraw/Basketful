import { expect, test } from 'vitest';
import { buildExport, EXPORT_FORMAT, exportFileName, type ExportTables } from './export';

const tables = (): ExportTables => ({
  household: { id: 'h1', name: 'Home', default_servings: 4 },
  stores: [
    { id: 's2', household_id: 'h1', name: 'Costco', position: 1 },
    { id: 's1', household_id: 'h1', name: 'Winco', position: 0 },
  ],
  tags: [
    { id: 'g-mex', household_id: null, family: 'cuisine', slug: 'mexican', label: 'Mexican' },
    { id: 'h-date', household_id: 'h1', family: 'other', slug: 'date-night', label: 'Date night' },
  ],
  recipes: [
    { id: 'r2', household_id: 'h1', created_at: '2026-05-01', search_text: "'soup':1" },
    { id: 'r1', household_id: 'h1', created_at: '2026-03-01', search_text: "'tacos':1" },
  ],
  recipe_versions: [
    { id: 'v1', recipe_id: 'r1', kind: 'original', title: 'Tacos', created_at: '2026-03-01' },
    { id: 'v2', recipe_id: 'r2', kind: 'original', title: 'Soup', created_at: '2026-05-01' },
  ],
  recipe_ingredients: [
    { version_id: 'v1', position: 1, name: 'lime' },
    { version_id: 'v1', position: 0, name: 'chicken thigh' },
    { version_id: 'v1', position: 10, name: 'salt' },
  ],
  recipe_tags: [
    { recipe_id: 'r1', tag_id: 'h-date', source: 'user', is_suppressed: false },
    { recipe_id: 'r1', tag_id: 'g-mex', source: 'auto', is_suppressed: false },
  ],
  ingredient_catalog: [{ canonical_name: 'onion' }, { canonical_name: 'garlic' }],
  plans: [{ id: 'p1', week_start: '2026-09-13' }],
  plan_days: [
    { plan_id: 'p1', day: 6 },
    { plan_id: 'p1', day: 0 },
  ],
  plan_recipes: [{ plan_id: 'p1', recipe_id: 'r1', day: null, position: 0 }],
  plan_items: [],
});

test('the file is self-describing, with counts', () => {
  const file = buildExport(tables(), new Date('2026-09-14T18:30:00Z'));
  expect(file).toMatchObject({
    format: EXPORT_FORMAT,
    version: 1,
    exported_at: '2026-09-14T18:30:00.000Z',
    household: { id: 'h1', name: 'Home' },
  });
  expect(file.counts).toEqual({
    stores: 2,
    tags: 1,
    recipes: 2,
    recipe_versions: 2,
    recipe_ingredients: 3,
    recipe_tags: 2,
    ingredient_catalog: 2,
    plans: 1,
    plan_days: 2,
    plan_recipes: 1,
    plan_items: 0,
  });
});

test('global tags are referenced by family and slug; only household tags are exported as rows', () => {
  const file = buildExport(tables(), new Date());
  expect(file.tags.map((t) => t.slug)).toEqual(['date-night']);
  expect(file.recipe_tags).toEqual([
    {
      recipe_id: 'r1',
      tag_id: 'g-mex',
      source: 'auto',
      is_suppressed: false,
      tag_family: 'cuisine',
      tag_slug: 'mexican',
      tag_is_global: true,
    },
    {
      recipe_id: 'r1',
      tag_id: 'h-date',
      source: 'user',
      is_suppressed: false,
      tag_family: 'other',
      tag_slug: 'date-night',
      tag_is_global: false,
    },
  ]);
});

test('derived search_text is left out; order is stable for diffing two exports', () => {
  const file = buildExport(tables(), new Date());
  expect(file.recipes.map((r) => r.id)).toEqual(['r1', 'r2']);
  expect(file.recipes.every((r) => !('search_text' in r))).toBe(true);
  expect(file.recipe_ingredients.map((i) => i.position)).toEqual([0, 1, 10]);
  expect(file.stores.map((s) => s.name)).toEqual(['Winco', 'Costco']);
  expect(file.plan_days.map((d) => d.day)).toEqual([0, 6]);
  expect(file.ingredient_catalog.map((c) => c.canonical_name)).toEqual(['garlic', 'onion']);
  expect(JSON.stringify(buildExport(tables(), new Date(0)))).toBe(
    JSON.stringify(buildExport(tables(), new Date(0))),
  );
});

test('file name uses the local calendar day', () => {
  expect(exportFileName(new Date(2026, 8, 14, 23, 59))).toBe('basketful-export-2026-09-14.json');
});
