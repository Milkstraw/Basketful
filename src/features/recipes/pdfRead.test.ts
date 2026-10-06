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

/** A pdf.js that opens a document of `numPages` empty pages, or fails as told. */
function stubPdfJs(opts: { numPages?: number; fail?: string }): PdfJsLike & { destroyed: boolean } {
  const stub = {
    destroyed: false,
    getDocument: () => ({
      promise: opts.fail
        ? Promise.reject(Object.assign(new Error(opts.fail), { name: opts.fail }))
        : Promise.resolve({
            numPages: opts.numPages ?? 1,
            getPage: async () => ({
              view: [0, 0, 612, 792],
              getTextContent: async () => ({ items: [] }),
            }),
            getMetadata: async () => ({ info: {} }),
          }),
      destroy: async () => void (stub.destroyed = true),
    }),
  };
  return stub;
}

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

  test('calls any other failure to open it damaged', async () => {
    expect(await code(readPdfWith(stubPdfJs({ fail: 'InvalidPDFException' }), pdf()))).toBe(
      'damaged',
    );
  });

  test('turns away a file that is not a PDF before opening it', async () => {
    const lib = stubPdfJs({});
    const getDocument = vi.spyOn(lib, 'getDocument');
    const photo = new File(['x'], 'card.jpg', { type: 'image/jpeg' });
    expect(await code(readPdfWith(lib, photo))).toBe('not_pdf');
    expect(getDocument).not.toHaveBeenCalled();
  });
});
