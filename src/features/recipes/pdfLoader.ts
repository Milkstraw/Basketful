// #102: the PDF reader and pdf.js are a chunk of their own, imported only when
// the person taps "Upload a PDF", so they add nothing to the app's first load.
export const loadPdfReader = () => import('./pdfReader');
