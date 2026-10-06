// #102: what can go wrong with a chosen PDF, and the checks that need no PDF
// library, so a wrong file is turned away before the reader loads.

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

export class PdfError extends Error {
  /** cause: what pdf.js threw, when the PDF could not be read, for the error report. */
  constructor(
    readonly code: PdfErrorCode,
    cause?: unknown,
  ) {
    super(`pdf ${code}`, cause === undefined ? undefined : { cause });
    this.name = 'PdfError';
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
      return 'The PDF reader did not load. Check your connection and try again.';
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
