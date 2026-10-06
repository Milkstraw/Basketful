// #102: the PDF reader, loaded only when the person taps "Upload a PDF"
// (import() in ImportRecipePage). The legacy build carries the polyfills the
// modern one leaves to the newest browsers; the worker is served from our own
// origin, so reading a PDF contacts no outside site.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { readPdfWith } from './pdfRead';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

export const readPdf = (file: File, signal?: AbortSignal) => readPdfWith(pdfjs, file, signal);
