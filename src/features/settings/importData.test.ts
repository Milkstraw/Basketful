import { beforeEach, expect, test, vi } from 'vitest';
import { buildExport, type ExportArchive } from '@/lib/export';
import { importHousehold } from './importData';

const upload = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() =>
  vi.fn<(paths: string[]) => Promise<{ error: null }>>(async () => ({ error: null })),
);
const rpc = vi.hoisted(() => vi.fn());

vi.mock('@/lib/report', () => ({ reportError: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: { storage: { from: () => ({ upload, remove }) }, rpc },
}));

const archive = (): ExportArchive => {
  const file = buildExport(
    {
      household: { id: 'h1' },
      stores: [],
      tags: [],
      recipes: [
        { id: 'r1', household_id: 'h1', image_path: 'h1/ok.jpg' },
        { id: 'r2', household_id: 'h1', image_path: 'h1/fails.jpg' },
        { id: 'r3', household_id: 'h1', image_path: 'h1/already.jpg' },
      ],
      recipe_versions: [],
      recipe_ingredients: [],
      recipe_tags: [],
      ingredient_catalog: [],
      plans: [],
      plan_days: [],
      plan_recipes: [],
      plan_items: [],
    },
    new Date(0),
  );
  const bytes = new Uint8Array([1]);
  return {
    file,
    images: new Map([
      ['images/ok.jpg', bytes],
      ['images/fails.jpg', bytes],
      ['images/already.jpg', bytes],
    ]),
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  upload.mockImplementation(async (path: string) => {
    if (path === 'h2/fails.jpg') return { error: new Error('Payload too large') };
    if (path === 'h2/already.jpg') return { error: new Error('The resource already exists') };
    return { data: { path }, error: null };
  });
});

test('uploads images into the target household first, then imports with failed paths cleared', async () => {
  rpc.mockResolvedValue({ data: { recipes: 3 }, error: null });

  const result = await importHousehold('h2', archive());

  expect(upload.mock.calls.map(([path]) => path)).toEqual([
    'h2/ok.jpg',
    'h2/fails.jpg',
    'h2/already.jpg',
  ]);
  expect(upload.mock.invocationCallOrder.at(-1)!).toBeLessThan(rpc.mock.invocationCallOrder[0]!);
  const [name, args] = rpc.mock.calls[0]!;
  expect(name).toBe('import_household');
  expect(args.p_household_id).toBe('h2');
  expect(args.p_data.recipes.map((r: { image_path: string | null }) => r.image_path)).toEqual([
    'h1/ok.jpg',
    null,
    'h1/already.jpg',
  ]);
  expect(result).toEqual({ counts: { recipes: 3 }, failedImages: 1 });
  expect(remove).not.toHaveBeenCalled();
});

test('a failed RPC removes only the objects this import created, and rethrows', async () => {
  const failure = { message: 'household is not empty', code: 'BF409' };
  rpc.mockResolvedValue({ data: null, error: failure });

  await expect(importHousehold('h2', archive())).rejects.toBe(failure);
  expect(remove).toHaveBeenCalledWith(['h2/ok.jpg']);
});
