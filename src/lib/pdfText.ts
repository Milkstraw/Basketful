// #102: a PDF's text, as pdf.js hands it over page by page, turned into the
// plain text a paste would be (#99), so the same reader finds the recipe.
// Pure: text items in, one string out.
//
// What a printed PDF looks like to pdf.js: one item per visual line (or per
// word, from some producers), in whatever order the page drew them; a step too
// long for the line wraps onto a second line; the print header and footer
// (date, page title, address, "1/3") sit at the top and bottom of every page,
// and on a two-page PDF would land in the middle of an ingredient list.
import { headingKind, type HeadingKind } from '../../netlify/functions/lib/extract/headings';

/** One pdf.js text item, reduced to what the assembly needs. y grows upwards. */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfPageText {
  /** The page's size, in the same units as the items' x and y. */
  width: number;
  height: number;
  items: PdfTextItem[];
}

interface Line {
  text: string;
  y: number;
  left: number;
  right: number;
  height: number;
}

/** A line with the measure of the page it is on, for joining across pages. */
interface PlacedLine extends Line {
  page: number;
  pageWidth: number;
  pageHeight: number;
  /** Where the text column ends on this line's page. */
  columnRight: number;
  /** The usual gap between two lines of this page, as a share of the text size. */
  lineGap: number;
}

/** The share of the page height, top and bottom, where a header or footer sits. */
const EDGE = 0.08;

/** A line that wrapped reaches at least this share of the page's width. */
const FULL = 0.75;

/** A gap wider than this share of the text height between two items on a line is a space. */
const SPACE_GAP = 0.15;

/** A browser's print timestamp, "10/6/26, 12:17 AM", at either end of a header. */
const TIMESTAMP =
  /(?:^\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?$)/i;
/** "Page 2", "Page 2 of 3": a page number that says so. */
const PAGE_LABEL = /^page\s+\d+(?:\s*(?:\/|of)\s*\d+)?$/i;
/**
 * "2" or "2/3" alone on a line: a page counter, or a serving count or an
 * amount the page put on its own line. A page counter when one sits at the
 * same edge of more than one page.
 */
const BARE_COUNTER = /^\d+(?:\s*(?:\/|of)\s*\d+)?$/i;
/** The page's address, as a footer prints it, with or without the counter after it. */
const ADDRESS = /^(?:https?:\/\/|www\.|about:blank)\S*(?:\s+(?:page\s+)?\d+\s*(?:\/|of)\s*\d+)?$/i;
/** A line that names its page: "Page 2", "2 of 3", "… 2/3". Only these repeat with their numbers changed. */
const PAGE_REF = /\bpage\s*\d+\b|\b\d+\s*(?:\/|of)\s*\d+\s*$/i;

/** The start of a new list item or step, which never continues the line above. */
const NEW_ITEM = /^(?:\d{1,2}\s*[.)]\s|step\s*\d|[•▢☐□■◻◽●▪◦‣*–-]\s)/i;
/** A sentence that has ended: nothing wraps after it. */
const SENTENCE_END = /[.!?]["'”’)]*$/;
/** An ingredient line cut off mid-phrase, which the next line finishes. */
const UNFINISHED =
  /(?:[,(/&+–-]|\b(?:and|or|with|of|for|to|into|in|plus|the|a|an|about|such as|cut|at|on|from|by))$/i;
/** An amount, which starts a new ingredient. */
const AMOUNT = /^[\d¼½¾⅓⅔⅛⅜⅝⅞]/;
/** The usual gap between lines, as a share of the text size, when a page has too few to measure. */
const LINE_GAP = 1.5;

/** A gap this many times a heading's height between two headings on one row parts two columns. */
const GUTTER = 3;
/** Text this much taller than the page's usual text is a heading, or a step's number. */
const LARGER = 1.2;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

/**
 * Where the right column starts when `row` is two headings side by side
 * ("Find cookware" and "Grab ingredients" on a meal-kit card), else null.
 */
function gutter(row: PdfTextItem[], body: number): number | null {
  for (let i = 1; i < row.length; i++) {
    const [a, b] = [row[i - 1]!, row[i]!];
    const tall = a.height > LARGER * body && b.height > LARGER * body;
    if (tall && b.x - (a.x + a.width) >= GUTTER * Math.max(a.height, b.height)) return b.x;
  }
  return null;
}

/**
 * The rows with each side-by-side block read a column at a time: the left
 * column, then the right. A block runs from a row of two headings to the first
 * row that crosses the gutter or holds a heading of its own ("Cook & enjoy").
 */
function inColumns(rows: PdfTextItem[][], body: number): PdfTextItem[][] {
  const out: PdfTextItem[][] = [];
  for (let i = 0; i < rows.length; i++) {
    const split = gutter(rows[i]!, body);
    if (split === null) {
      out.push(rows[i]!);
      continue;
    }
    const left: PdfTextItem[][] = [];
    const right: PdfTextItem[][] = [];
    let j = i;
    for (; j < rows.length; j++) {
      const row = rows[j]!;
      const crosses = row.some((it) => it.x < split && it.x + it.width > split);
      const heading = row.some((it) => it.height > LARGER * body);
      if (j > i && (crosses || heading)) break;
      const l = row.filter((it) => it.x < split);
      const r = row.filter((it) => it.x >= split);
      if (l.length) left.push(l);
      if (r.length) right.push(r);
    }
    out.push(...left, ...right);
    i = j - 1;
  }
  return out;
}

/**
 * Rebuild the page's lines from its items, in reading order: top to bottom,
 * then left to right, and two columns side by side one after the other. Not
 * the order the page drew them, which a producer may choose freely: iPhone
 * printing draws a page font by font, so every bold heading ("Ingredients",
 * "Instructions") came after all the text under it.
 */
function pageLines(page: PdfPageText): Line[] {
  const items = page.items.filter((item) => item.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PdfTextItem[][] = [];
  for (const item of items) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (first && first.y - item.y <= 0.5 * Math.max(first.height, item.height)) row.push(item);
    else rows.push([item]);
  }
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  const body = median(items.map((item) => item.height));
  return inColumns(rows, body).map((row) => {
    const height = Math.max(...row.map((item) => item.height));
    let text = '';
    let right = -Infinity;
    for (const item of row) {
      const spaced = /\s$/.test(text) || /^\s/.test(item.str);
      text += text && !spaced && item.x - right > SPACE_GAP * height ? ` ${item.str}` : item.str;
      right = Math.max(right, item.x + item.width);
    }
    // A step's number set large in the margin ("1  Fill a large pot") is
    // written "1." so it reads as a numbered step, not as an amount.
    const [first, ...rest] = row;
    if (rest.length && /^\d{1,2}$/.test(first!.str.trim())) {
      const textHeight = Math.max(...rest.map((item) => item.height));
      if (first!.height > LARGER * textHeight) text = text.replace(/^(\d{1,2})/, '$1.');
    }
    return {
      text: text.replace(/\s+/g, ' ').trim(),
      y: row[0]!.y,
      left: row[0]!.x,
      right,
      height,
    };
  });
}

/**
 * What a running header or footer keeps from page to page: its text, with the
 * numbers blanked only on a line that names its page ("Recipes, page 2").
 * "Step 4" and "Step 7" are different lines.
 */
function shape(text: string): string {
  const t = text.toLowerCase();
  return PAGE_REF.test(t) ? t.replace(/\d+/g, '#') : t;
}

const atEdge = (line: Line, page: PdfPageText) =>
  page.height > 0 && (line.y > page.height * (1 - EDGE) || line.y < page.height * EDGE);

function isPrintMark(text: string): boolean {
  return TIMESTAMP.test(text) || PAGE_LABEL.test(text) || ADDRESS.test(text);
}

const side = (line: Line, page: PdfPageText) =>
  line.y > page.height * (1 - EDGE) ? 'top' : 'bottom';

/** The pages' lines without the header and footer a browser prints on each page. */
function withoutHeaders(pages: PdfPageText[]): Line[][] {
  const lines = pages.map(pageLines);
  // How many pages each edge line, by shape, appears on, and how many pages
  // have a bare number at their top or at their foot.
  const seen = new Map<string, number>();
  lines.forEach((pageLines, p) => {
    const page = pages[p]!;
    const edge = pageLines.filter((l) => atEdge(l, page));
    const keys = new Set([
      ...edge.map((l) => shape(l.text)),
      ...edge.filter((l) => BARE_COUNTER.test(l.text)).map((l) => `#${side(l, page)}`),
    ]);
    for (const key of keys) seen.set(key, (seen.get(key) ?? 0) + 1);
  });
  const repeated = (key: string) => (seen.get(key) ?? 0) > 1;
  return lines.map((pageLines, p) => {
    const page = pages[p]!;
    return pageLines.filter(
      (l) =>
        !atEdge(l, page) ||
        !(
          isPrintMark(l.text) ||
          repeated(shape(l.text)) ||
          (BARE_COUNTER.test(l.text) && repeated(`#${side(l, page)}`))
        ),
    );
  });
}

/** The usual gap between two lines of a page, as a share of their size: the median. */
function usualLineGap(lines: Line[]): number {
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const [a, b] = [lines[i - 1]!, lines[i]!];
    const size = Math.max(a.height, b.height);
    const gap = (a.y - b.y) / size;
    if (size > 0 && Math.abs(a.height - b.height) <= 0.15 * size && gap > 0 && gap < 3) {
      gaps.push(gap);
    }
  }
  if (gaps.length < 3) return LINE_GAP;
  gaps.sort((x, y) => x - y);
  return gaps[Math.floor(gaps.length / 2)]!;
}

/**
 * True when `line` carries on the sentence `prev` wrapped:
 * - `prev` runs most of the way across the page and stops short of the
 *   column's edge by less than the next line's first word, so that word did
 *   not fit; or, above the first heading, `prev` stops mid-phrase;
 * - they are the same size; `prev` has not ended a sentence; `line` is not a
 *   heading and does not start a new item;
 * - in an ingredient list, where a short line is an ingredient of its own,
 *   `prev` was cut off mid-phrase and `line` does not start with an amount;
 * - on one page, `line` sits about a usual line's gap below; across a page
 *   break, `prev` is at the foot of a page and `line` at the top of the next.
 */
function continues(prev: PlacedLine, line: Line, page: number, block: HeadingKind | null) {
  const size = Math.max(prev.height, line.height);
  if (Math.abs(prev.height - line.height) > 0.15 * size) return false;
  if (/:$/.test(prev.text) || SENTENCE_END.test(prev.text)) return false;
  if (NEW_ITEM.test(line.text) || headingKind(line.text)) return false;
  if (block === 'ingredients' && (!UNFINISHED.test(prev.text) || AMOUNT.test(line.text))) {
    return false;
  }
  // Above the first heading, a title cut off mid-phrase ("… Zucchini &") goes on
  // however short its line.
  const title = block === null && UNFINISHED.test(prev.text);
  if (!title && prev.right < FULL * prev.pageWidth) return false;
  if (page === prev.page) {
    const gap = prev.y - line.y;
    if (!(gap > 0 && gap <= Math.max(1.6, 1.2 * prev.lineGap) * size)) return false;
  } else if (page !== prev.page + 1 || prev.y > 0.3 * prev.pageHeight) {
    return false;
  }
  if (title) return true;
  const charWidth = (line.right - line.left) / Math.max(1, line.text.length);
  const firstWord = line.text.split(' ')[0] ?? '';
  // The word, a space before it, and half a letter of slack.
  return prev.columnRight - prev.right < (firstWord.length + 1.5) * charWidth;
}

/** The text of every page, in page order, one line per line of the recipe. */
export function assemblePdfText(pages: PdfPageText[]): string {
  const out: PlacedLine[] = [];
  /** The block the lines so far are in: an ingredient list joins lines more carefully. */
  let block: HeadingKind | null = null;
  withoutHeaders(pages).forEach((lines, page) => {
    if (!lines.length) return;
    const { width: pageWidth, height: pageHeight } = pages[page]!;
    // The column ends where the widest line does, or as far from the right
    // as the text starts from the left: printed margins are even.
    const left = Math.min(...lines.map((l) => l.left));
    const columnRight = Math.max(pageWidth - left, ...lines.map((l) => l.right));
    const lineGap = usualLineGap(lines);
    const measure = { page, pageWidth, pageHeight, columnRight, lineGap };
    lines.forEach((line, i) => {
      const prev = out.at(-1);
      // Only the page's first line may continue the last page's last.
      const across = i === 0 && line.y < 0.7 * pageHeight;
      if (!prev || across || !continues(prev, line, page, block)) {
        out.push({ ...line, ...measure });
        block = headingKind(line.text) ?? block;
        return;
      }
      const hyphenated = /[a-z]-$/i.test(prev.text) && /^[a-z]/.test(line.text);
      prev.text += hyphenated ? line.text : ` ${line.text}`;
      Object.assign(prev, { y: line.y, left: line.left, right: line.right, ...measure });
    });
  });
  return out.map((l) => l.text).join('\n');
}

/** True when the text holds no letters at all: a scan, or only page numbers. */
export function hasNoText(text: string): boolean {
  return !/\p{L}/u.test(text);
}

const FILE_NAME = /\.(?:pdf|docx?|pages|rtf|odt|txt|html?|jpe?g|png|heic)$/i;
/** A page's address, which a browser uses as the title of a page that has none. */
const WEB_ADDRESS = /^(?:(?:https?|file|about|blob|data):\S*|www\.\S+)$/i;
const UNTITLED = /^(?:untitled(?:\s+document)?|document\s*\d*)$/i;
/** " - Example Site", " | Example Site", " – Example Site" at the end of a tab title. */
const SITE_SUFFIX = /\s+[-|–—]\s+[^-|–—]+$/;

const comparable = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The PDF's own title, when it is one: not a file name, a web address or "Untitled", and
 * without a site name after it when the part before is a line of the text.
 */
export function pdfMetadataTitle(title: string | null | undefined, text: string): string | null {
  const t = title?.replace(/\s+/g, ' ').trim();
  if (!t || FILE_NAME.test(t) || UNTITLED.test(t) || WEB_ADDRESS.test(t)) return null;
  const head = t.replace(SITE_SUFFIX, '');
  if (head !== t && head) {
    const lines = new Set(text.split('\n').map(comparable));
    if (lines.has(comparable(head))) return head;
  }
  return t;
}

/** A title from the file's name: "lentil_soup.pdf" → "lentil soup". */
export function fileNameTitle(name: string): string | null {
  return (
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || null
  );
}
