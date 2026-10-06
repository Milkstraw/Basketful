// #102: a PDF's text, as pdf.js hands it over page by page, turned into the
// plain text a paste would be (#99), so the same reader finds the recipe.
// Pure: text items in, one string out.
//
// What a printed PDF looks like to pdf.js: one item per visual line (or per
// word, from some producers), in the order the page drew them; a step too
// long for the line wraps onto a second line; the print header and footer
// (date, page title, address, "1/3") sit at the top and bottom of every page,
// and on a two-page PDF would land in the middle of an ingredient list.

/** One pdf.js text item, reduced to what the assembly needs. y grows upwards. */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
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
  /** Where the text column ends on this line's page. */
  columnRight: number;
  pageWidth: number;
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
/** A page counter, "2/3", "Page 2 of 3", or a bare page number. */
const COUNTER = /^(?:page\s+)?\d+(?:\s*(?:\/|of)\s*\d+)?$/i;
/** The page's address, as a footer prints it, with or without the counter after it. */
const ADDRESS = /^(?:https?:\/\/|www\.|about:blank)\S*(?:\s+(?:page\s+)?\d+\s*(?:\/|of)\s*\d+)?$/i;
/** A line that names its page: "Page 2", "2 of 3", "… 2/3". Only these repeat with their numbers changed. */
const PAGE_REF = /\bpage\s*\d+\b|\b\d+\s*(?:\/|of)\s*\d+\s*$/i;

/** The start of a new list item or step, which never continues the line above. */
const NEW_ITEM = /^(?:\d{1,2}\s*[.)]\s|step\s*\d|[•▢☐□■◻◽●▪◦‣*–-]\s)/i;

/** Rebuild the page's lines from its items, in the order the page drew them. */
function pageLines(page: PdfPageText): Line[] {
  const lines: Line[] = [];
  // Not narrowed to null: end() below sets it from a closure.
  let line = null as Line | null;
  const end = () => {
    if (line) {
      const text = line.text.replace(/\s+/g, ' ').trim();
      if (text) lines.push({ ...line, text });
    }
    line = null;
  };

  for (const item of page.items) {
    if (item.str) {
      const height: number = item.height || line?.height || 0;
      if (line && Math.abs(item.y - line.y) > 0.5 * Math.max(line.height, height)) end();
      if (!line) {
        line = { text: item.str, y: item.y, left: item.x, right: item.x + item.width, height };
      } else {
        const gap = item.x - line.right;
        const spaced = /\s$/.test(line.text) || /^\s/.test(item.str);
        line.text +=
          !spaced && gap > SPACE_GAP * Math.max(line.height, height) ? ` ${item.str}` : item.str;
        line.left = Math.min(line.left, item.x);
        line.right = Math.max(line.right, item.x + item.width);
        line.height = Math.max(line.height, height);
      }
    }
    if (item.hasEOL) end();
  }
  end();
  return lines;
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
  return TIMESTAMP.test(text) || COUNTER.test(text) || ADDRESS.test(text);
}

/** The pages' lines without the header and footer a browser prints on each page. */
function withoutHeaders(pages: PdfPageText[]): Line[][] {
  const lines = pages.map(pageLines);
  // How many pages each edge line, by shape, appears on.
  const seen = new Map<string, number>();
  lines.forEach((pageLines, p) => {
    const shapes = new Set(pageLines.filter((l) => atEdge(l, pages[p]!)).map((l) => shape(l.text)));
    for (const s of shapes) seen.set(s, (seen.get(s) ?? 0) + 1);
  });
  return lines.map((pageLines, p) =>
    pageLines.filter(
      (l) => !atEdge(l, pages[p]!) || !(isPrintMark(l.text) || (seen.get(shape(l.text)) ?? 0) > 1),
    ),
  );
}

/**
 * True when `line` carries on the sentence `prev` wrapped: `prev` runs most of
 * the way across the page and stops short of the column's edge by less than
 * the next line's first word, so that word did not fit; the two are the same
 * size, and `line` does not start a new item. On one page, `line` also sits a
 * normal line's gap below; across a page break, it is the next page's first.
 */
function continues(prev: PlacedLine, line: Line, samePage: boolean): boolean {
  const size = Math.max(prev.height, line.height);
  if (Math.abs(prev.height - line.height) > 0.15 * size) return false;
  if (/:$/.test(prev.text) || NEW_ITEM.test(line.text)) return false;
  if (prev.right < FULL * prev.pageWidth) return false;
  if (samePage && !(prev.y - line.y > 0 && prev.y - line.y <= 1.6 * size)) return false;
  const charWidth = (line.right - line.left) / Math.max(1, line.text.length);
  const firstWord = line.text.split(' ')[0] ?? '';
  // The word, a space before it, and half a letter of slack.
  return prev.columnRight - prev.right < (firstWord.length + 1.5) * charWidth;
}

/** The text of every page, in page order, one line per line of the recipe. */
export function assemblePdfText(pages: PdfPageText[]): string {
  const out: PlacedLine[] = [];
  withoutHeaders(pages).forEach((lines, p) => {
    if (!lines.length) return;
    const pageWidth = pages[p]!.width;
    // The column ends where the widest line does, or as far from the right
    // as the text starts from the left: printed margins are even.
    const left = Math.min(...lines.map((l) => l.left));
    const columnRight = Math.max(pageWidth - left, ...lines.map((l) => l.right));
    lines.forEach((line, i) => {
      const prev = out.at(-1);
      if (!prev || !continues(prev, line, i > 0)) {
        out.push({ ...line, columnRight, pageWidth });
        return;
      }
      const hyphenated = /[a-z]-$/i.test(prev.text) && /^[a-z]/.test(line.text);
      prev.text += hyphenated ? line.text : ` ${line.text}`;
      Object.assign(prev, {
        y: line.y,
        left: line.left,
        right: line.right,
        columnRight,
        pageWidth,
      });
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
const WEB_ADDRESS = /^(?:[a-z][a-z+.-]*:|www\.)\S*$/i;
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
