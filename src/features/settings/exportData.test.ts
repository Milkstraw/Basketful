import { afterEach, expect, test, vi } from 'vitest';
import { downloadExport, loadExport } from './exportData';

const ranges = vi.hoisted(() => [] as [string, number, number][]);
const rowsFor = vi.hoisted(() => (table: string): Record<string, unknown>[] => {
  if (table === 'recipe_ingredients') {
    return Array.from({ length: 2345 }, (_, i) => ({ id: `i${i}`, version_id: 'v1', position: i }));
  }
  if (table === 'recipes') return [{ id: 'r1', created_at: '2026-01-01', search_text: 'x' }];
  if (table === 'plans') return [{ id: 'p1', week_start: '2026-09-13' }];
  return [];
});

vi.mock('@/lib/supabase', () => ({
  supabase: {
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
  const file = await loadExport('h1', new Date('2026-09-14T12:00:00Z'));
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
});

test('downloads a dated JSON file', async () => {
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

  const file = await loadExport('h1');
  downloadExport(file, new Date(2026, 8, 14));

  expect(downloaded).toBe('basketful-export-2026-09-14.json');
  expect(created[0]?.type).toBe('application/json');
  expect(JSON.parse(await created[0]!.text())).toMatchObject({ format: 'basketful-export' });
  vi.unstubAllGlobals();
});
