// #115: every error the app shows carries a code, so whoever sees it can send
// it over and the owner can look it up here and find the matching error
// report. A code is "E", two digits for the area, two for what went wrong
// there: E1402 is area 14 (importing a PDF), reason 02. Pure.
//
// A code never changes meaning once released. One no longer used stays here,
// marked retired, so an old report still reads.

export const ERROR_AREAS = {
  10: 'The app itself',
  11: 'Signing in and the household',
  12: 'Recipes: saving, editing, photos, tags',
  13: 'Importing from a link or pasted text',
  14: 'Importing a PDF',
  15: 'The plan',
  16: 'The shopping list',
  17: 'Settings',
  18: 'The admin portal',
} as const;

export const ERROR_CODES = {
  E1401: 'The chosen file is not a PDF.',
  E1402: 'The PDF is locked with a password.',
  E1403: 'The PDF is over 20 MB.',
  E1404: 'The PDF has more than 30 pages.',
  E1405: 'The PDF has no text to read: a scan or a photo.',
  E1406: 'The PDF reader did not load (offline, or a newer version went live).',
  E1410: 'pdf.js says the file is not a valid PDF.',
  E1411: 'pdf.js could not open the PDF, for another reason.',
  E1412: 'pdf.js could not open one of the pages.',
  E1413: 'pdf.js could not read the text of one of the pages.',
  E1414: 'The app could not put the pages’ text together.',
  E1499: 'Something else went wrong while reading the PDF.',
} as const satisfies Record<string, string>;

export type ErrorCode = keyof typeof ERROR_CODES;

/** "E" and four digits. */
export const ERROR_CODE_FORMAT = /^E\d{4}$/;

/** The area a code belongs to: E1402 → 14. */
export const errorArea = (code: string) => Number(code.slice(1, 3));

/**
 * What a tap on the code copies: the code and the app version, "E1402 · 1.3.0",
 * then, for an unforeseen failure, what the error itself said, so a report
 * from a phone with no console still says what broke.
 */
export function errorCodeCopy(code: ErrorCode, version: string, cause?: unknown): string {
  const copied = `${code} · ${version}`;
  if (cause === undefined || cause === null) return copied;
  const { name, message } = cause as { name?: unknown; message?: unknown };
  const detail = [name, message].filter((part) => typeof part === 'string' && part).join(': ');
  // ponytail: one line, cut at 300 characters; a stack trace if that proves too little.
  const line = (detail || String(cause)).replace(/\s+/g, ' ').trim().slice(0, 300);
  return line ? `${copied} · ${line}` : copied;
}
