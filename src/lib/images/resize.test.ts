import { afterEach, describe, expect, test, vi } from 'vitest';
import { fitWithin, JPEG_QUALITY, MAX_EDGE, resizeToJpeg } from './resize';

describe('fitWithin', () => {
  test.each([
    [4000, 3000, 1600, 1200],
    [3000, 4000, 1200, 1600],
    [1600, 900, 1600, 900],
    [800, 600, 800, 600], // never upscales
    [5000, 10, 1600, 3],
    [10, 100000, 1, 1600], // a sliver keeps at least 1 px
  ])('%i x %i -> %i x %i', (w, h, ew, eh) => {
    expect(fitWithin(w, h)).toEqual({ width: ew, height: eh });
  });
});

// jsdom has no canvas or image decoder, so both are stood in for; what is
// checked is what resizeToJpeg asks the browser for.
describe('resizeToJpeg (spec section 10: output is JPEG with longest edge <= 1600 px)', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('draws onto a canvas no larger than 1600 px and encodes JPEG at 0.82', async () => {
    const close = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 4032, height: 3024, close })),
    );
    const drawImage = vi.fn();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue({
      drawImage,
      fillRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const toBlob = vi
      .spyOn(canvas, 'toBlob')
      .mockImplementation((cb, type) => cb(new Blob(['jpeg'], { type })));
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) =>
      tag === 'canvas' ? canvas : create(tag),
    );

    const out = await resizeToJpeg(new Blob(['png'], { type: 'image/png' }));

    expect(out.type).toBe('image/jpeg');
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', JPEG_QUALITY);
    expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(MAX_EDGE);
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200);
    expect(close).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
