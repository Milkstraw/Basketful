import { expect, test } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  buildExport,
  EXPORT_FORMAT,
  exportFileName,
  ExportFormatError,
  imageEntryName,
  importCounts,
  importImageUploads,
  importPayload,
  packExport,
  parseExport,
  readExportArchive,
  type ExportTables,
} from './export';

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
    version: 2,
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

test('curated Basketful recipes and their versions, ingredients, and tags are left out', () => {
  const t = tables();
  t.recipes.push({ id: 'g1', household_id: null, created_at: '2026-01-01' });
  t.recipe_versions.push({ id: 'gv1', recipe_id: 'g1', kind: 'original', title: 'Curated' });
  t.recipe_ingredients.push({ version_id: 'gv1', position: 0, name: 'lentils' });
  t.recipe_tags.push({ recipe_id: 'g1', tag_id: 'g-mex', source: 'user', is_suppressed: false });
  const file = buildExport(t, new Date(0));
  expect(file).toEqual(buildExport(tables(), new Date(0)));
  expect(JSON.stringify(file)).not.toContain('g1');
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
  expect(exportFileName(new Date(2026, 8, 14, 23, 59))).toBe('basketful-export-2026-09-14.zip');
});

test('image entries drop the household prefix', () => {
  expect(imageEntryName('h1/r1-abc.jpg')).toBe('images/r1-abc.jpg');
  expect(imageEntryName('h1/nested/r1.png')).toBe('images/nested/r1.png');
  expect(imageEntryName('r1.jpg')).toBeNull();
  expect(imageEntryName('h1/')).toBeNull();
});

const withImages = (): ExportTables => ({
  ...tables(),
  recipes: [
    { id: 'r1', household_id: 'h1', created_at: '2026-03-01', image_path: 'h1/r1.jpg' },
    { id: 'r2', household_id: 'h1', created_at: '2026-05-01', image_path: 'h1/r2-x.png' },
    { id: 'r3', household_id: 'h1', created_at: '2026-06-01', image_path: 'h1/gone.jpg' },
    { id: 'r4', household_id: 'h1', created_at: '2026-07-01', image_path: null },
  ],
});

test('round trip: export with images, zip, then import uploads and the RPC payload', () => {
  const file = buildExport(withImages(), new Date('2026-09-14T00:00:00Z'), ['h1/gone.jpg']);
  expect(file.missing_images).toEqual(['h1/gone.jpg']);
  const images = new Map([
    ['h1/r1.jpg', new Uint8Array([0xff, 0xd8, 1])],
    ['h1/r2-x.png', new Uint8Array([0x89, 2])],
  ]);

  const archive = readExportArchive(packExport(file, images));
  expect(archive.file).toEqual(file);
  expect([...archive.images.keys()].sort()).toEqual(['images/r1.jpg', 'images/r2-x.png']);

  const uploads = importImageUploads(archive, 'h2');
  expect(uploads.map(({ entry, path, contentType }) => ({ entry, path, contentType }))).toEqual([
    { entry: 'images/r1.jpg', path: 'h2/r1.jpg', contentType: 'image/jpeg' },
    { entry: 'images/r2-x.png', path: 'h2/r2-x.png', contentType: 'image/png' },
  ]);
  expect(uploads[0]!.bytes).toEqual(new Uint8Array([0xff, 0xd8, 1]));
  expect(importCounts(archive)).toEqual({
    recipes: 4,
    plans: 1,
    stores: 2,
    catalog: 2,
    tags: 1,
    images: 2,
  });

  // r2's upload failed and r3 was never exported: only r1 keeps image_path.
  // Everything else goes to the RPC exactly as exported.
  const payload = importPayload(archive.file, new Set(['images/r1.jpg']));
  expect(payload.recipes.map((r) => [r.id, r.image_path])).toEqual([
    ['r1', 'h1/r1.jpg'],
    ['r2', null],
    ['r3', null],
    ['r4', null],
  ]);
  expect(payload).toEqual({ ...file, recipes: payload.recipes });
  expect(payload.recipe_tags[0]).toMatchObject({ tag_slug: 'mexican', tag_is_global: true });
  expect(Object.keys(payload).sort()).toEqual(
    [
      'format',
      'version',
      'exported_at',
      'counts',
      'household',
      'stores',
      'tags',
      'recipes',
      'recipe_versions',
      'recipe_ingredients',
      'recipe_tags',
      'ingredient_catalog',
      'plans',
      'plan_days',
      'plan_recipes',
      'plan_items',
      'missing_images',
    ].sort(),
  );
  // The archive is not mutated.
  expect(archive.file.recipes[1]!.image_path).toBe('h1/r2-x.png');
});

test('a bare v1 JSON export still reads, with no images', () => {
  const v1 = { ...buildExport(withImages(), new Date(0)), version: 1 as const };
  delete v1.missing_images;
  const archive = readExportArchive(strToU8(JSON.stringify(v1)));
  expect(archive.file.version).toBe(1);
  expect(archive.images.size).toBe(0);
  expect(importPayload(archive.file, new Set()).recipes.every((r) => r.image_path === null)).toBe(
    true,
  );
});

test('malformed files fail with a clear message', () => {
  const good = buildExport(tables(), new Date(0));
  expect(() => parseExport(null)).toThrow('not a Basketful export');
  expect(() => parseExport({ ...good, format: 'other' })).toThrow('not a Basketful export');
  expect(() => parseExport({ ...good, version: 3 })).toThrow('version 3');
  expect(() => parseExport({ ...good, recipes: undefined, plans: {} })).toThrow(
    'incomplete: no recipes, plans',
  );
  expect(() => readExportArchive(strToU8('{nope'))).toThrow(ExportFormatError);
  expect(() => readExportArchive(new Uint8Array([0x50, 0x4b, 0, 0]))).toThrow('damaged');
  expect(() => readExportArchive(zipSync({ 'other.json': strToU8('{}') }))).toThrow(
    'no basketful-export.json',
  );
});
