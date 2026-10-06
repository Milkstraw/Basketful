import { describe, expect, test } from 'vitest';
import { checkPdfFile, MAX_PDF_BYTES, pdfErrorMessage, type PdfErrorCode } from './pdfImport';

describe('checkPdfFile', () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });

  test('accepts a PDF by its type or its name', () => {
    expect(checkPdfFile(file('soup.pdf', 'application/pdf'))).toBeNull();
    expect(checkPdfFile(file('soup.PDF', ''))).toBeNull();
    expect(checkPdfFile(file('soup', 'application/pdf'))).toBeNull();
  });

  test('turns away another kind of file', () => {
    expect(checkPdfFile(file('soup.jpg', 'image/jpeg'))).toBe('not_pdf');
    expect(checkPdfFile(file('soup.docx', ''))).toBe('not_pdf');
  });

  test('turns away a PDF over 20 MB, and takes one of exactly 20 MB', () => {
    expect(checkPdfFile(file('big.pdf', 'application/pdf', MAX_PDF_BYTES + 1))).toBe('too_large');
    expect(checkPdfFile(file('big.pdf', 'application/pdf', MAX_PDF_BYTES))).toBeNull();
  });
});

describe('pdfErrorMessage', () => {
  test('gives one line for each reason', () => {
    const codes: PdfErrorCode[] = [
      'not_pdf',
      'damaged',
      'password',
      'too_large',
      'too_many_pages',
      'no_text',
      'reader_unavailable',
    ];
    for (const code of codes) expect(pdfErrorMessage(code)).toMatch(/^[^\n]+\.$/);
    expect(pdfErrorMessage('no_text')).toBe('This PDF has no readable text. Try Add by hand.');
    expect(pdfErrorMessage('too_many_pages')).toBe('That PDF has more than 30 pages.');
  });
});
