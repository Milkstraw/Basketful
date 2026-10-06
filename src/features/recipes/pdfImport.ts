// #102: what can go wrong with a chosen PDF, and the checks that need no PDF
// library, so a wrong file is turned away before the reader loads.
import type { ErrorCode } from '@/lib/errorCodes';

export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 30;

export type PdfErrorCode =
  | 'not_pdf'
  | 'damaged'
  | 'password'
  | 'too_large'
  | 'too_many_pages'
  | 'no_text'
  | 'reader_unavailable';

/** The code each reason shows when the failing step does not give a closer one (#115). */
const REASON_CODES: Record<PdfErrorCode, ErrorCode> = {
  not_pdf: 'E1401',
  password: 'E1402',
  too_large: 'E1403',
  too_many_pages: 'E1404',
  no_text: 'E1405',
  reader_unavailable: 'E1406',
  damaged: 'E1499',
};

export class PdfError extends Error {
  /** The code shown with the message, and carried in the error report. */
  readonly errorCode: ErrorCode;

  constructor(
    readonly code: PdfErrorCode,
    /**
     * errorCode: the step that failed, where it is known (E1410…E1414).
     * cause: what pdf.js threw, for the error report.
     */
    { errorCode, cause }: { errorCode?: ErrorCode; cause?: unknown } = {},
  ) {
    const shown = errorCode ?? REASON_CODES[code];
    // The code in the message puts it in the console line and in Sentry.
    super(`pdf ${code} ${shown}`, cause === undefined ? undefined : { cause });
    this.name = 'PdfError';
    this.errorCode = shown;
  }
}

/** Failures on our side rather than the person's file: worth an error report. */
export const isPdfReaderFault = (error: unknown) =>
  error instanceof PdfError && (error.code === 'damaged' || error.code === 'reader_unavailable');

/** One line for the person: why this PDF cannot be read. */
export function pdfErrorMessage(code: PdfErrorCode): string {
  switch (code) {
    case 'not_pdf':
      return 'That file is not a PDF.';
    case 'damaged':
      return 'That PDF could not be read. It may be damaged.';
    case 'password':
      return 'That PDF is locked with a password.';
    case 'too_large':
      return 'That PDF is over 20 MB.';
    case 'too_many_pages':
      return `That PDF has more than ${MAX_PDF_PAGES} pages.`;
    case 'no_text':
      return 'This PDF has no readable text. Try Add by hand.';
    case 'reader_unavailable':
      return 'The PDF reader did not load. Reload the app and try again.';
  }
}

/** The checks on the file itself, before it is opened: its kind and its size. */
export function checkPdfFile(file: {
  name: string;
  type: string;
  size: number;
}): PdfErrorCode | null {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return 'not_pdf';
  if (file.size > MAX_PDF_BYTES) return 'too_large';
  return null;
}
