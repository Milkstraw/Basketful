// The headings that open a block of a recipe written as plain text. Shared by
// the paste reader (text.ts, #99) and the PDF reader in the app (#102), so
// it imports nothing: the app bundle must not pull in the HTML extractors.

// "Grab ingredients" and "Cook & enjoy" head a meal-kit card (Mealime).
export const INGREDIENTS = /^(?:(?:grab|gather)\s+(?:the\s+|your\s+)?)?ingredients?(?:\s+list)?$/i;
export const METHOD =
  /^(?:instructions?|directions?|method|preparation|steps|how to make(?: it| this)?|cooking instructions|cook (?:&|and) enjoy)$/i;
// Blocks that end the method; notes are kept, the rest is dropped.
export const NOTES = /^(?:(?:recipe\s+)?notes?|tips(?: and tricks)?|cook'?s notes?)$/i;
export const OTHER =
  /^(?:nutrition(?:\s+(?:facts|information|info))?|equipment|(?:find\s+)?cookware|video|storage|did you make this recipe\??|course|cuisine|keyword|author|calories|reviews?|comments?|related recipes?)$/i;

/** A heading line as written, without a Markdown "#" or a trailing colon. */
export function heading(line: string): string {
  return line
    .replace(/^#+\s*/, '')
    .replace(/:\s*$/, '')
    .trim();
}

export type HeadingKind = 'ingredients' | 'method' | 'notes' | 'other';

/** The block a line opens when it is a heading, else null. */
export function headingKind(line: string): HeadingKind | null {
  const h = heading(line);
  if (INGREDIENTS.test(h)) return 'ingredients';
  if (METHOD.test(h)) return 'method';
  if (NOTES.test(h)) return 'notes';
  if (OTHER.test(h)) return 'other';
  return null;
}
