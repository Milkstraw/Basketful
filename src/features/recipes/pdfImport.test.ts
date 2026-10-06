import { describe, expect, test } from 'vitest';
import { ERROR_CODES } from '@/lib/errorCodes';
import {
  checkPdfFile,
  MAX_PDF_BYTES,
  PdfError,
  pdfErrorMessage,
  type PdfErrorCode,
} from './pdfImport';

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

describe('PdfError codes (#115)', () => {
  const reasons: PdfErrorCode[] = [
    'not_pdf',
    'damaged',
    'password',
    'too_large',
    'too_many_pages',
    'no_text',
    'reader_unavailable',
  ];

  test('every reason has its own listed code, carried in the message', () => {
    const codes = reasons.map((reason) => new PdfError(reason).errorCode);
    expect(new Set(codes).size).toBe(reasons.length);
    for (const reason of reasons) {
      const error = new PdfError(reason);
      expect(ERROR_CODES).toHaveProperty(error.errorCode);
      expect(error.message).toBe(`pdf ${reason} ${error.errorCode}`);
    }
  });

  test('the failing step’s code wins over the reason’s', () => {
    expect(new PdfError('damaged').errorCode).toBe('E1499');
    expect(new PdfError('damaged', { errorCode: 'E1413' }).errorCode).toBe('E1413');
  });
});
