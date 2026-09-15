import { beforeEach, describe, expect, test, vi } from 'vitest';
import { removeRecipePhoto, uploadRecipePhoto } from './photo';

const upload = vi.fn();
const remove = vi.fn();
const update = vi.fn();
const eq = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: (...args: unknown[]) => upload(...args),
        remove: (...args: unknown[]) => remove(...args),
      }),
    },
    from: () => ({
      update: (values: unknown) => {
        update(values);
        return { eq: (...args: unknown[]) => eq(...args) };
      },
    }),
  },
}));
vi.mock('@/lib/images/resize', () => ({
  resizeToJpeg: vi.fn(async () => new Blob(['jpeg'], { type: 'image/jpeg' })),
}));
const reportError = vi.fn();
vi.mock('@/lib/report', () => ({ reportError: (...args: unknown[]) => reportError(...args) }));

const input = {
  householdId: 'h1',
  recipeId: 'r1',
  file: new Blob(['photo']),
  previousPath: null as string | null,
};

beforeEach(() => {
  vi.restoreAllMocks();
  upload.mockReset().mockResolvedValue({ data: { path: 'new' }, error: null });
  remove.mockReset().mockResolvedValue({ data: null, error: null });
  update.mockReset();
  eq.mockReset().mockResolvedValue({ error: null });
  reportError.mockReset();
});

describe('uploadRecipePhoto', () => {
  test('uploads to a fresh household path and sets image_path; no previous object to remove', async () => {
    const path = await uploadRecipePhoto(input);
    expect(path).toMatch(/^h1\/r1-.+\.jpg$/);
    expect(upload).toHaveBeenCalledWith(path, expect.any(Blob), { contentType: 'image/jpeg' });
    expect(update).toHaveBeenCalledWith({ image_path: path });
    expect(eq).toHaveBeenCalledWith('id', 'r1');
    expect(remove).not.toHaveBeenCalled();
  });

  test('replace: uploads new, points the recipe at it, then removes the old object', async () => {
    const path = await uploadRecipePhoto({ ...input, previousPath: 'h1/r1-old.jpg' });
    expect(update).toHaveBeenCalledWith({ image_path: path });
    expect(remove).toHaveBeenCalledWith(['h1/r1-old.jpg']);
    expect(reportError).not.toHaveBeenCalled();
  });

  test('the old object failing to delete is logged but not fatal, and does not throw', async () => {
    remove.mockResolvedValue({ data: null, error: new Error('not found') });
    await expect(uploadRecipePhoto({ ...input, previousPath: 'h1/r1-old.jpg' })).resolves.toEqual(
      expect.stringMatching(/^h1\/r1-.+\.jpg$/),
    );
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      event: 'remove_old_recipe_photo',
      recipe_id: 'r1',
    });
  });

  test('a failed recipe update rolls back the new upload and throws, leaving previousPath alone', async () => {
    update.mockImplementationOnce(() => {});
    eq.mockResolvedValueOnce({ error: new Error('network') });
    await expect(uploadRecipePhoto({ ...input, previousPath: 'h1/r1-old.jpg' })).rejects.toThrow(
      'network',
    );
    // Rolled back the orphaned upload, and never touched the still-current previous object.
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith([expect.stringMatching(/^h1\/r1-.+\.jpg$/)]);
    expect(remove).not.toHaveBeenCalledWith(['h1/r1-old.jpg']);
  });

  test('an upload failure throws without touching the recipe', async () => {
    upload.mockResolvedValue({ data: null, error: new Error('quota') });
    await expect(uploadRecipePhoto(input)).rejects.toThrow('quota');
    expect(update).not.toHaveBeenCalled();
  });
});

describe('removeRecipePhoto', () => {
  test('clears image_path then deletes the object', async () => {
    await removeRecipePhoto('r1', 'h1/r1-old.jpg');
    expect(update).toHaveBeenCalledWith({ image_path: null });
    expect(eq).toHaveBeenCalledWith('id', 'r1');
    expect(remove).toHaveBeenCalledWith(['h1/r1-old.jpg']);
  });

  test('a delete failure is logged but does not throw', async () => {
    remove.mockResolvedValue({ data: null, error: new Error('not found') });
    await expect(removeRecipePhoto('r1', 'h1/r1-old.jpg')).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      event: 'remove_recipe_photo',
      recipe_id: 'r1',
    });
  });

  test('a failed recipe update throws and never touches storage', async () => {
    eq.mockResolvedValueOnce({ error: new Error('network') });
    await expect(removeRecipePhoto('r1', 'h1/r1-old.jpg')).rejects.toThrow('network');
    expect(remove).not.toHaveBeenCalled();
  });
});
