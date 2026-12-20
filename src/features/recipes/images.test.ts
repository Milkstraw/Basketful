import { beforeEach, describe, expect, test, vi } from 'vitest';
import { copyRecipeImage } from './images';

const upload = vi.fn();
const update = vi.fn();
const eq = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'jwt-1' } } }) },
    storage: { from: () => ({ upload: (...args: unknown[]) => upload(...args) }) },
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

const input = { householdId: 'h1', recipeId: 'r1', imageUrl: 'https://cdn.example.com/a.jpg' };

beforeEach(() => {
  vi.restoreAllMocks();
  upload.mockReset().mockResolvedValue({ data: { path: 'h1/r1.jpg' }, error: null });
  update.mockReset();
  eq.mockReset().mockResolvedValue({ error: null });
  reportError.mockReset();
});

describe('copyRecipeImage', () => {
  test('fetches through the function, uploads the JPEG to the household path, sets image_path', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('png', { status: 200 }));

    await expect(copyRecipeImage(input)).resolves.toBe('h1/r1.jpg');

    expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/fetch-image',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ authorization: 'Bearer jwt-1' }),
        body: JSON.stringify({ url: input.imageUrl }),
      }),
    );
    expect(upload).toHaveBeenCalledWith('h1/r1.jpg', expect.any(Blob), {
      contentType: 'image/jpeg',
      upsert: true,
    });
    expect(update).toHaveBeenCalledWith({
      image_path: 'h1/r1.jpg',
      image_source_url: input.imageUrl,
    });
    expect(eq).toHaveBeenCalledWith('id', 'r1');
    expect(reportError).not.toHaveBeenCalled();
  });

  // Spec section 10: a 403 from the image host returns an error and the client
  // leaves image_path null with the recipe saved.
  test('a 403 from the image host leaves image_path unset, logs, and does not throw', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({ error: 'http_error', status: 403 }, { status: 502 }),
    );

    await expect(copyRecipeImage(input)).resolves.toBeNull();

    expect(upload).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ httpStatus: 502, code: 'http_error', siteStatus: 403 }),
      { event: 'copy_recipe_image', recipe_id: 'r1', code: 'E1222' },
    );
  });

  test('an upload failure also resolves null without touching the recipe', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('png'));
    upload.mockResolvedValue({ data: null, error: new Error('quota') });
    await expect(copyRecipeImage(input)).resolves.toBeNull();
    expect(update).not.toHaveBeenCalled();
  });
});
