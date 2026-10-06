// #102: read a chosen PDF's text with pdf.js, on the device. The pdf.js module
// is passed in, so the browser hands over the lazily loaded library and its
// worker (pdfReader.ts) and the Node test hands over the library alone.
import { assemblePdfText, hasNoText, pdfMetadataTitle, type PdfPageText } from '@/lib/pdfText';
import { checkPdfFile, MAX_PDF_PAGES, PdfError } from './pdfImport';

interface PdfPageLike {
  /** The page as shown: rotation applied, origin top left, y down. */
  getViewport(params: { scale: number }): { width: number; height: number; transform: number[] };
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

/**
 * pdf.js text items placed on the page as it is shown, so a rotated page
 * reads like any other, with y measured up from the page's foot.
 */
function pageText(page: PdfPageLike, items: unknown[]): PdfPageText {
  const viewport = page.getViewport({ scale: 1 });
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = viewport.transform;
  return {
    width: viewport.width,
    height: viewport.height,
    items: items.flatMap((raw) => {
      const item = raw as {
        str?: unknown;
        transform?: number[];
        width?: number;
        height?: number;
        hasEOL?: boolean;
      };
      if (typeof item.str !== 'string' || !item.transform) return [];
      const x = item.transform[4] ?? 0;
      const y = item.transform[5] ?? 0;
      return [
        {
          str: item.str,
          x: a * x + c * y + e,
          y: viewport.height - (b * x + d * y + f),
          width: item.width ?? 0,
          height: item.height ?? 0,
          hasEOL: !!item.hasEOL,
        },
      ];
    }),
  };
}

const errorName = (error: unknown) => (error as { name?: string } | null)?.name;

/**
 * The PDF's text and title. A signal that aborts, because another PDF was
 * chosen, closes the document and stops the reading.
 */
export async function readPdfWith(
  pdfjs: PdfJsLike,
  file: Blob & { name: string },
  signal?: AbortSignal,
): Promise<PdfText> {
  const problem = checkPdfFile(file);
  if (problem) throw new PdfError(problem);

  const data = new Uint8Array(await file.arrayBuffer());
  // Every PDF starts with this header, give or take some leading bytes.
  if (!new TextDecoder('latin1').decode(data.subarray(0, 1024)).includes('%PDF-')) {
    throw new PdfError('not_pdf');
  }
  signal?.throwIfAborted();

  const task = pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true });
  const stop = () => void task.destroy().catch(() => {});
  signal?.addEventListener('abort', stop, { once: true });
  try {
    let doc: PdfDocumentLike;
    try {
      doc = await task.promise;
    } catch (error) {
      if (errorName(error) === 'PasswordException') throw new PdfError('password');
      throw new PdfError('damaged', error);
    }
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError('too_many_pages');

    const pages = await Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const page = await doc.getPage(i + 1);
        return pageText(page, (await page.getTextContent()).items);
      }),
    );
    const text = assemblePdfText(pages);
    if (hasNoText(text)) throw new PdfError('no_text');

    const info = (await doc.getMetadata().catch(() => null))?.info as
      { Title?: unknown } | undefined;
    const title = typeof info?.Title === 'string' ? info.Title : null;
    signal?.throwIfAborted();
    return { text, title: pdfMetadataTitle(title, text) };
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    throw error instanceof PdfError ? error : new PdfError('damaged', error);
  } finally {
    signal?.removeEventListener('abort', stop);
    await task.destroy().catch(() => {});
  }
}
