// #102: read a chosen PDF's text with pdf.js, on the device. The pdf.js module
// is passed in, so the browser hands over the lazily loaded library and its
// worker (pdfReader.ts) and the Node test hands over the library alone.
import { assemblePdfText, hasNoText, pdfMetadataTitle, type PdfPageText } from '@/lib/pdfText';
import { checkPdfFile, MAX_PDF_PAGES, PdfError } from './pdfImport';

interface PdfPageLike {
  view: number[];
  getTextContent(): Promise<{ items: unknown[] }>;
}

interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<PdfPageLike>;
  getMetadata(): Promise<{ info: unknown }>;
}

/** The part of pdf.js this needs. */
export interface PdfJsLike {
  getDocument(source: { data: Uint8Array; isEvalSupported?: boolean; disableFontFace?: boolean }): {
    promise: Promise<PdfDocumentLike>;
    destroy(): Promise<void>;
  };
}

export interface PdfText {
  /** Every page's text, in page order, as a paste would be. */
  text: string;
  /** The PDF's own title, when it has a usable one. */
  title: string | null;
}

/** pdf.js text items with their position, measured up from the page's foot. */
function pageText(page: PdfPageLike, items: unknown[]): PdfPageText {
  const [left = 0, bottom = 0, right = 0, top = 0] = page.view;
  return {
    width: right - left,
    height: top - bottom,
    items: items.flatMap((raw) => {
      const item = raw as {
        str?: unknown;
        transform?: number[];
        width?: number;
        height?: number;
        hasEOL?: boolean;
      };
      if (typeof item.str !== 'string' || !item.transform) return [];
      return [
        {
          str: item.str,
          x: (item.transform[4] ?? 0) - left,
          y: (item.transform[5] ?? 0) - bottom,
          width: item.width ?? 0,
          height: item.height ?? 0,
          hasEOL: !!item.hasEOL,
        },
      ];
    }),
  };
}

const errorName = (error: unknown) => (error as { name?: string } | null)?.name;

export async function readPdfWith(
  pdfjs: PdfJsLike,
  file: Blob & { name: string },
): Promise<PdfText> {
  const problem = checkPdfFile(file);
  if (problem) throw new PdfError(problem);

  const data = new Uint8Array(await file.arrayBuffer());
  // Every PDF starts with this header, give or take some leading bytes.
  if (!new TextDecoder('latin1').decode(data.subarray(0, 1024)).includes('%PDF-')) {
    throw new PdfError('not_pdf');
  }

  const task = pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true });
  try {
    let doc: PdfDocumentLike;
    try {
      doc = await task.promise;
    } catch (error) {
      throw new PdfError(errorName(error) === 'PasswordException' ? 'password' : 'damaged');
    }
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError('too_many_pages');

    const pages: PdfPageText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push(pageText(page, (await page.getTextContent()).items));
    }
    const text = assemblePdfText(pages);
    if (hasNoText(text)) throw new PdfError('no_text');

    const info = (await doc.getMetadata().catch(() => null))?.info as
      { Title?: unknown } | undefined;
    const title = typeof info?.Title === 'string' ? info.Title : null;
    return { text, title: pdfMetadataTitle(title, text) };
  } catch (error) {
    throw error instanceof PdfError ? error : new PdfError('damaged');
  } finally {
    await task.destroy().catch(() => {});
  }
}
