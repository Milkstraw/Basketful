// #102: read a chosen PDF's text with pdf.js, on the device. The pdf.js module
// is passed in, so the browser hands over the lazily loaded library and its
// worker (pdfReader.ts) and the Node test hands over the library alone.
import { assemblePdfText, hasNoText, pdfMetadataTitle, type PdfPageText } from '@/lib/pdfText';
import type { ErrorCode } from '@/lib/errorCodes';
import { checkPdfFile, MAX_PDF_PAGES, PdfError } from './pdfImport';

interface PdfPageLike {
  /** The page as shown: rotation applied, origin top left, y down. */
  getViewport(params: { scale: number }): { width: number; height: number; transform: number[] };
  streamTextContent(): ReadableStream<{ items: unknown[] }>;
}

interface PdfDocumentLike {
  numPages: number;
  getPage(n: number): Promise<PdfPageLike>;
  getMetadata(): Promise<{ info: unknown }>;
}

/** Where pdf.js finds the character maps and standard fonts some PDFs need to give up their text. */
export interface PdfAssets {
  cMapUrl: string;
  cMapPacked: boolean;
  standardFontDataUrl: string;
}

/** The part of pdf.js this needs. */
export interface PdfJsLike {
  getDocument(
    source: {
      data: Uint8Array;
      isEvalSupported?: boolean;
      disableFontFace?: boolean;
    } & Partial<PdfAssets>,
  ): {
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
 * A page's text items. Not page.getTextContent(): that reads pdf.js's stream
 * with `for await`, and iPhone Safari's ReadableStream cannot be iterated so
 * ("undefined is not a function", E1413), while the WebKit in CI can.
 */
async function textItems(page: PdfPageLike): Promise<unknown[]> {
  const reader = page.streamTextContent().getReader();
  const items: unknown[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return items;
    items.push(...value.items);
  }
}

/**
 * Run one step of the reading; a failure there is "damaged" with the step's
 * code (#115), so the code on screen says where it broke.
 */
async function step<T>(errorCode: ErrorCode, run: () => T | Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (cause) {
    throw cause instanceof PdfError ? cause : new PdfError('damaged', { errorCode, cause });
  }
}

/**
 * The PDF's text and title. A signal that aborts, because another PDF was
 * chosen, closes the document and stops the reading.
 */
export async function readPdfWith(
  pdfjs: PdfJsLike,
  file: Blob & { name: string },
  signal?: AbortSignal,
  assets?: PdfAssets,
): Promise<PdfText> {
  const problem = checkPdfFile(file);
  if (problem) throw new PdfError(problem);

  // Before the whole file is read into memory, which a replaced read need not do.
  signal?.throwIfAborted();
  const data = new Uint8Array(await file.arrayBuffer());
  // Every PDF starts with this header, give or take some leading bytes.
  if (!new TextDecoder('latin1').decode(data.subarray(0, 1024)).includes('%PDF-')) {
    throw new PdfError('not_pdf');
  }
  signal?.throwIfAborted();

  const task = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    ...assets,
  });
  const stop = () => void task.destroy().catch(() => {});
  signal?.addEventListener('abort', stop, { once: true });
  try {
    let doc: PdfDocumentLike;
    try {
      doc = await task.promise;
    } catch (cause) {
      if (errorName(cause) === 'PasswordException') throw new PdfError('password');
      const errorCode = errorName(cause) === 'InvalidPDFException' ? 'E1410' : 'E1411';
      throw new PdfError('damaged', { errorCode, cause });
    }
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfError('too_many_pages');

    // Every page is waited for, so none is left failing unwatched when one
    // fails or the read is stopped; then the first failure, if any, is thrown.
    const settled = await Promise.allSettled(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const page = await step('E1412', () => doc.getPage(i + 1));
        const items = await step('E1413', () => textItems(page));
        return step('E1414', () => pageText(page, items));
      }),
    );
    const failed = settled.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
    const pages = settled.map((r) => (r as PromiseFulfilledResult<PdfPageText>).value);
    const text = await step('E1414', () => assemblePdfText(pages));
    if (hasNoText(text)) throw new PdfError('no_text');

    const info = (await doc.getMetadata().catch(() => null))?.info as
      { Title?: unknown } | undefined;
    const title = typeof info?.Title === 'string' ? info.Title : null;
    signal?.throwIfAborted();
    return { text, title: pdfMetadataTitle(title, text) };
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    throw error instanceof PdfError ? error : new PdfError('damaged', { cause: error });
  } finally {
    signal?.removeEventListener('abort', stop);
    await task.destroy().catch(() => {});
  }
}
