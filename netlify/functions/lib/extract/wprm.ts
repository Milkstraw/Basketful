// WP Recipe Maker card notes (spec P5-10). Notes are not in schema.org, so no
// tier finds them; they only exist in the rendered card. Pure: a loaded page in,
// text out.
import type { CheerioAPI } from 'cheerio/slim';
import { blockText } from './values';

/**
 * The card's notes text, or null. Only a page with exactly one card container
 * answers: on a roundup we cannot tell which recipe a card belongs to, and a
 * wrong note is worse than none.
 */
export function wprmNotes($: CheerioAPI): string | null {
  // ponytail: one card per page; mapping cards to recipes on roundups if asked for.
  const cards = $('div.wprm-recipe-container');
  if (cards.length !== 1) return null;
  const notes = cards.find('div.wprm-recipe-notes').first();
  if (!notes.length) return null;
  const text = blockText(notes.html() ?? '');
  // A lone stray character ("-", "*") is not a note.
  return text.replace(/[^\p{L}\p{N}]/gu, '').length > 1 ? text : null;
}
