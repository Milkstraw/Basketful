// #102: the PDF reader and pdf.js are a chunk of their own, imported only on
// the PDF page (#120), so they add nothing to the app's first load anywhere else.
export const loadPdfReader = () => import('./pdfReader');
