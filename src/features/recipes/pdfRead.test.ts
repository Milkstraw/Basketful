// @vitest-environment node
// #102: the fixture PDFs (scripts/make-pdf-fixtures.mjs: a recipe page printed
// to PDF by a browser) through the real pdf.js, without the browser worker.
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPlainText } from '../../../netlify/functions/lib/extract/text';
import { PdfError } from './pdfImport';
import { readPdfWith, type PdfJsLike } from './pdfRead';

const fixture = (name: string, type = 'application/pdf') =>
  new File([readFileSync(new URL(`../../test/pdf/${name}`, import.meta.url))], name, { type });

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'read',
    (error: unknown) => (error instanceof PdfError ? error.code : String(error)),
  );

describe('readPdfWith, real PDFs', () => {
  test('reads a printed recipe page: the text in order, the wrapped step joined, no header or footer', async () => {
    const { text, title } = await readPdfWith(pdfjs, fixture('recipe.pdf'));
    expect(title).toBe('Weeknight Lentil Soup');
    expect(text).not.toMatch(/kitchen\.example|12:\d\d|1\/1/);
    const recipe = extractPlainText(text);
    expect(recipe.title).toBe('Weeknight Lentil Soup');
    expect(recipe.servings).toBe(4);
    expect(recipe.prepMinutes).toBe(10);
    expect(recipe.ingredients).toEqual([
      '1 cup dried brown lentils',
      '1 onion, diced',
      '2 carrots, sliced',
      '4 cups vegetable broth',
      '1 teaspoon ground cumin',
    ]);
    expect(recipe.instructions.map((s) => s.text)).toEqual([
      'Soften the onion and carrots in a large pot over medium heat with a splash of oil, stirring now and then, until the onion is clear and just starting to brown at the edges.',
      'Add the lentils, broth and cumin.',
      'Simmer until the lentils are tender.',
    ]);
  });

  test('reads both pages in order, so the ingredient list across the page break comes through whole', async () => {
    const { text, title } = await readPdfWith(pdfjs, fixture('recipe-two-pages.pdf'));
    expect(title).toBe('Big Batch Chili');
    const recipe = extractPlainText(text);
    expect(recipe.ingredients).toEqual([
      '2 pounds ground beef',
      '2 onions, diced',
      '4 cloves garlic, minced',
      '2 cans kidney beans, drained',
      '2 cans diced tomatoes',
      '3 tablespoons chili powder',
      '1 tablespoon ground cumin',
      '2 teaspoons salt',
    ]);
    expect(recipe.instructions).toHaveLength(2);
  });

  test('reads a meal-kit card: cookware and ingredients side by side, each step with its own list', async () => {
    const { text } = await readPdfWith(pdfjs, fixture('recipe-card.pdf'));
    const recipe = extractPlainText(text);
    expect(recipe.title).toBe('Lemon Herb Chicken Rice');
    expect(recipe.servings).toBe(2);
    expect(recipe.ingredients).toEqual([
      '1 lb chicken thighs, boneless skinless',
      '1 cup long grain white rice',
      '2 lemons',
      'olive oil',
      'salt',
    ]);
    expect(recipe.instructions.map((s) => s.text)).toEqual([
      'Rinse the rice, then simmer it in salted water until tender and all the water has gone, about eighteen minutes in all.',
      'Brown the chicken in the oil.',
      'Squeeze the lemons over everything and serve.',
    ]);
  });

  test('reads where ReadableStream cannot be iterated with for await, as on an iPhone', async () => {
    // iPhone Safari: pdf.js's own getTextContent() fails there with
    // "TypeError: undefined is not a function (near '...e of t...')", E1413.
    const proto = ReadableStream.prototype as unknown as Record<symbol, unknown>;
    const iterate = Object.getOwnPropertyDescriptor(proto, Symbol.asyncIterator);
    delete proto[Symbol.asyncIterator];
    try {
      const page = await (
        await pdfjs.getDocument({
          data: new Uint8Array(readFileSync(new URL('../../test/pdf/recipe.pdf', import.meta.url))),
        }).promise
      ).getPage(1);
      await expect(page.getTextContent()).rejects.toThrow(TypeError);
      const { title } = await readPdfWith(pdfjs, fixture('recipe-two-pages.pdf'));
      expect(title).toBe('Big Batch Chili');
    } finally {
      if (iterate) Object.defineProperty(proto, Symbol.asyncIterator, iterate);
    }
  });

  test('reads a page of over 100 text items, which pdf.js streams in chunks', async () => {
    const { text, title } = await readPdfWith(pdfjs, fixture('recipe-long.pdf'));
    expect(title).toBe('Pantry Minestrone');
    const recipe = extractPlainText(text);
    expect(recipe.ingredients).toHaveLength(60);
    expect(recipe.ingredients.at(-1)).toBe('60 cups vegetable number 60');
    expect(recipe.instructions).toHaveLength(30);
  });

  test('turns away a scan: no text layer, only the print header and footer', async () => {
    expect(await code(readPdfWith(pdfjs, fixture('scan.pdf')))).toBe('no_text');
  });

  test('turns away a file that is called a PDF but is not one', async () => {
    const fake = new File(['Lentil Soup\nIngredients\n1 onion'], 'soup.pdf', {
      type: 'application/pdf',
    });
    expect(await code(readPdfWith(pdfjs, fake))).toBe('not_pdf');
  });

  test('turns away a damaged PDF', async () => {
    const bytes = readFileSync(new URL('../../test/pdf/recipe.pdf', import.meta.url)).subarray(
      0,
      400,
    );
    expect(
      await code(readPdfWith(pdfjs, new File([bytes], 'cut.pdf', { type: 'application/pdf' }))),
    ).toBe('damaged');
  });
});

const UPRIGHT = { width: 612, height: 792, transform: [1, 0, 0, -1, 0, 792] };

/**
 * A pdf.js that opens a document of `numPages` pages holding `items`, shown
 * through `viewport`, or fails as told.
 */
function stubPdfJs(opts: {
  numPages?: number;
  fail?: string;
  items?: unknown[];
  viewport?: typeof UPRIGHT;
  onTextContent?: () => void;
  /** Page numbers whose text cannot be read. */
  failPages?: number[];
  /** Page numbers that cannot be opened. */
  failOpenPages?: number[];
}): PdfJsLike & { destroyed: boolean; source?: unknown } {
  const open = () => ({
    promise: opts.fail
      ? Promise.reject(Object.assign(new Error(opts.fail), { name: opts.fail }))
      : Promise.resolve({
          numPages: opts.numPages ?? 1,
          getPage: async (n: number) => {
            if (opts.failOpenPages?.includes(n)) throw new Error(`page ${n} will not open`);
            return {
              getViewport: () => opts.viewport ?? UPRIGHT,
              streamTextContent: () =>
                new ReadableStream({
                  start(controller) {
                    opts.onTextContent?.();
                    if (opts.failPages?.includes(n)) {
                      controller.error(new Error(`page ${n} broken`));
                      return;
                    }
                    controller.enqueue({ items: opts.items ?? [] });
                    controller.close();
                  },
                }),
            };
          },
          getMetadata: async () => ({ info: {} }),
        }),
    destroy: async () => void (stub.destroyed = true),
  });
  const stub = {
    destroyed: false,
    source: undefined as unknown,
    getDocument: (source: unknown) => {
      stub.source = source;
      return open();
    },
  };
  return stub;
}

/** A text item as pdf.js gives it: position in the transform, in unrotated page space. */
const item = (str: string, x: number, y: number) => ({
  str,
  transform: [10, 0, 0, 10, x, y],
  width: str.length * 5,
  height: 10,
  hasEOL: true,
});

describe('readPdfWith, limits and locks', () => {
  const pdf = () => fixture('recipe.pdf');

  test('turns away a PDF over 30 pages, and closes it', async () => {
    const lib = stubPdfJs({ numPages: 31 });
    expect(await code(readPdfWith(lib, pdf()))).toBe('too_many_pages');
    expect(lib.destroyed).toBe(true);
  });

  test('reads a PDF of exactly 30 pages', async () => {
    // Thirty empty pages: read, then turned away for having no text.
    expect(await code(readPdfWith(stubPdfJs({ numPages: 30 }), pdf()))).toBe('no_text');
  });

  test('turns away a password-protected PDF', async () => {
    expect(await code(readPdfWith(stubPdfJs({ fail: 'PasswordException' }), pdf()))).toBe(
      'password',
    );
  });

  test('calls any other failure to open it damaged, keeping what pdf.js threw for the report', async () => {
    const error = await readPdfWith(stubPdfJs({ fail: 'InvalidPDFException' }), pdf()).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PdfError);
    expect((error as PdfError).code).toBe('damaged');
    expect(((error as PdfError).cause as Error).name).toBe('InvalidPDFException');
  });
});

/** The code a read fails with. */
const errorCode = (promise: Promise<unknown>) =>
  promise.then(
    () => 'read',
    (error: unknown) => (error instanceof PdfError ? error.errorCode : String(error)),
  );

describe('readPdfWith: the error code says which step failed (#115)', () => {
  const pdf = () => fixture('recipe.pdf');
  const items = [item('Salt', 50, 600)];

  test('opening: not a valid PDF E1410, anything else E1411', async () => {
    expect(await errorCode(readPdfWith(stubPdfJs({ fail: 'InvalidPDFException' }), pdf()))).toBe(
      'E1410',
    );
    expect(await errorCode(readPdfWith(stubPdfJs({ fail: 'UnknownErrorException' }), pdf()))).toBe(
      'E1411',
    );
  });

  test('a page that will not open E1412; a page whose text will not read E1413', async () => {
    expect(
      await errorCode(readPdfWith(stubPdfJs({ numPages: 2, items, failOpenPages: [2] }), pdf())),
    ).toBe('E1412');
    expect(
      await errorCode(readPdfWith(stubPdfJs({ numPages: 2, items, failPages: [2] }), pdf())),
    ).toBe('E1413');
  });

  test('our own placing of the text failing E1414', async () => {
    const broken = { width: 612, height: 792, transform: null as unknown as number[] };
    expect(await errorCode(readPdfWith(stubPdfJs({ items, viewport: broken }), pdf()))).toBe(
      'E1414',
    );
  });

  test('the person’s own file problems keep their own codes', async () => {
    expect(await errorCode(readPdfWith(stubPdfJs({ fail: 'PasswordException' }), pdf()))).toBe(
      'E1402',
    );
    expect(await errorCode(readPdfWith(stubPdfJs({ numPages: 31 }), pdf()))).toBe('E1404');
    expect(await errorCode(readPdfWith(stubPdfJs({ items: [] }), pdf()))).toBe('E1405');
    expect(await errorCode(readPdfWith(pdfjs, fixture('scan.pdf')))).toBe('E1405');
  });

  test('the code is in the error’s message, so the report can be searched for it', async () => {
    const error = await readPdfWith(stubPdfJs({ numPages: 2, items, failPages: [2] }), pdf()).catch(
      (e: unknown) => e,
    );
    expect((error as Error).message).toBe('pdf damaged E1413');
  });
});

describe('readPdfWith: pages, rotation, stopping', () => {
  const pdf = () => fixture('recipe.pdf');

  test('reads a page turned on its side the right way up', async () => {
    // A landscape page stored portrait and turned 90 degrees: pdf.js's viewport
    // for /Rotate 90 at scale 1 maps (x, y) to (y, x).
    const turned = { width: 792, height: 612, transform: [0, 1, 1, 0, 0, 0] };
    const { text } = await readPdfWith(
      stubPdfJs({
        viewport: turned,
        // Top to bottom as shown: larger x in page space is lower on the turned page.
        items: [
          item('Lentil Soup', 100, 50),
          item('Ingredients', 130, 50),
          item('1 onion', 160, 50),
        ],
      }),
      pdf(),
    );
    expect(text).toBe('Lentil Soup\nIngredients\n1 onion');
  });

  test('a page that cannot be read makes the PDF damaged, and leaves no failure unwatched', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const error = await readPdfWith(
        stubPdfJs({ numPages: 5, items: [item('Salt', 50, 600)], failPages: [2, 3, 4] }),
        pdf(),
      ).catch((e: unknown) => e);
      expect((error as PdfError).code).toBe('damaged');
      expect(((error as PdfError).cause as Error).message).toBe('page 2 broken');
      await new Promise((r) => setTimeout(r, 0));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });

  test('hands pdf.js the character maps and standard fonts it is given', async () => {
    const lib = stubPdfJs({ items: [item('Salt', 50, 600)] });
    const assets = {
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
    };
    await readPdfWith(lib, pdf(), undefined, assets);
    expect(lib.source).toMatchObject({ ...assets, isEvalSupported: false });
  });

  test('a read already stopped does not load the file', async () => {
    const file = pdf();
    const arrayBuffer = vi.spyOn(file, 'arrayBuffer');
    const controller = new AbortController();
    controller.abort();
    const error = await readPdfWith(stubPdfJs({}), file, controller.signal).catch(
      (e: unknown) => e,
    );
    expect((error as Error).name).toBe('AbortError');
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  test('stops reading, and closes the PDF, when another PDF is chosen', async () => {
    const controller = new AbortController();
    const lib = stubPdfJs({
      numPages: 3,
      items: [item('Salt', 50, 600)],
      onTextContent: () => controller.abort(),
    });
    const error = await readPdfWith(lib, pdf(), controller.signal).catch((e: unknown) => e);
    expect((error as Error).name).toBe('AbortError');
    expect(error).not.toBeInstanceOf(PdfError);
    expect(lib.destroyed).toBe(true);
  });

  test('turns away a file that is not a PDF before opening it', async () => {
    const lib = stubPdfJs({});
    const getDocument = vi.spyOn(lib, 'getDocument');
    const photo = new File(['x'], 'card.jpg', { type: 'image/jpeg' });
    expect(await code(readPdfWith(lib, photo))).toBe('not_pdf');
    expect(getDocument).not.toHaveBeenCalled();
  });
});
