// #102: the PDF reader, loaded only when the person taps "Upload a PDF"
// (pdfLoader.ts). The legacy build carries the polyfills the modern one
// leaves to the newest browsers. The worker, the character maps and the
// standard fonts (vite.config.ts serves those at /pdfjs/) all come from our
// own origin, so reading a PDF contacts no outside site.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { readPdfWith } from './pdfRead';

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

const ASSETS = {
  cMapUrl: '/pdfjs/cmaps/',
  cMapPacked: true,
  standardFontDataUrl: '/pdfjs/standard_fonts/',
};

export const readPdf = (file: File, signal?: AbortSignal) =>
  readPdfWith(pdfjs, file, signal, ASSETS);
