import { afterEach, expect, test, vi } from 'vitest';
import { readExportArchive } from '@/lib/export';
import { downloadExport, loadExport } from './exportData';

const ranges = vi.hoisted(() => [] as [string, number, number][]);
const rowsFor = vi.hoisted(() => (table: string): Record<string, unknown>[] => {
  if (table === 'recipe_ingredients') {
    return Array.from({ length: 2345 }, (_, i) => ({ id: `i${i}`, version_id: 'v1', position: i }));
  }
  if (table === 'recipes') {
    return [
      {
        id: 'r1',
        household_id: 'h1',
        created_at: '2026-01-01',
        search_text: 'x',
        image_path: 'h1/r1.jpg',
      },
      { id: 'r2', household_id: 'h1', created_at: '2026-01-02', image_path: 'h1/gone.jpg' },
      { id: 'r3', household_id: 'h1', created_at: '2026-01-03', image_path: null },
      // A curated Basketful recipe: readable, but not the household's data.
      { id: 'g1', household_id: null, created_at: '2026-01-04', image_path: null },
    ];
  }
  if (table === 'recipe_versions') return [{ id: 'v1', recipe_id: 'r1', kind: 'original' }];
  if (table === 'plans') return [{ id: 'p1', week_start: '2026-09-13' }];
  return [];
});
const download = vi.hoisted(() =>
  vi.fn(async (path: string) =>
    path === 'h1/r1.jpg'
      ? { data: new Blob([new Uint8Array([1, 2, 3])]), error: null }
      : { data: null, error: new Error('Object not found') },
  ),
);

vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    storage: { from: () => ({ download }) },
    from: (table: string) => {
      if (table === 'households') {
        const single = async () => ({ data: { id: 'h1', name: 'Home' }, error: null });
        return { select: () => ({ eq: () => ({ single }) }) };
      }
      const query = {
        order: () => query,
        range: async (from: number, to: number) => {
          ranges.push([table, from, to]);
          return { data: rowsFor(table).slice(from, to + 1), error: null };
        },
      };
      return { select: () => query };
    },
  },
}));

afterEach(() => vi.restoreAllMocks());

test('reads past the 1000-row page limit and builds the file', async () => {
  const { file } = await loadExport('h1', new Date('2026-09-14T12:00:00Z'));
  expect(file.counts.recipe_ingredients).toBe(2345);
  expect(
    ranges.filter(([t]) => t === 'recipe_ingredients').map(([, from, to]) => [from, to]),
  ).toEqual([
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
  // A short first page means one request.
  expect(ranges.filter(([t]) => t === 'recipes')).toHaveLength(1);
  expect(file.household).toEqual({ id: 'h1', name: 'Home' });
  expect(file.recipes[0]).not.toHaveProperty('search_text');
  // RLS returns curated Basketful recipes too; the export keeps only the household's.
  expect(file.recipes.map((r) => r.id)).toEqual(['r1', 'r2', 'r3']);
});

test('reads each stored image; a failed read is recorded, not fatal', async () => {
  download.mockClear();
  const { file, images } = await loadExport('h1');
  expect(download.mock.calls.map(([path]) => path)).toEqual(['h1/r1.jpg', 'h1/gone.jpg']);
  expect([...images.keys()]).toEqual(['h1/r1.jpg']);
  expect(file.missing_images).toEqual(['h1/gone.jpg']);
});

test('downloads a dated zip holding the JSON and the images', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const created: Blob[] = [];
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: (blob: Blob) => {
      created.push(blob);
      return 'blob:export';
    },
    revokeObjectURL: vi.fn(),
  });
  let downloaded = '';
  click.mockImplementation(function (this: HTMLAnchorElement) {
    downloaded = this.download;
  });

  downloadExport(await loadExport('h1'), new Date(2026, 8, 14));

  expect(downloaded).toBe('basketful-export-2026-09-14.zip');
  expect(created[0]?.type).toBe('application/zip');
  const archive = readExportArchive(new Uint8Array(await created[0]!.arrayBuffer()));
  expect(archive.file).toMatchObject({ format: 'basketful-export', version: 2 });
  expect(archive.images.get('images/r1.jpg')).toEqual(new Uint8Array([1, 2, 3]));
  vi.unstubAllGlobals();
});
