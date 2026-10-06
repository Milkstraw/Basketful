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
  right: number;
  height: number;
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
        line = { text: item.str, y: item.y, right: item.x + item.width, height };
      } else {
        const gap = item.x - line.right;
        const spaced = /\s$/.test(line.text) || /^\s/.test(item.str);
        line.text +=
          !spaced && gap > SPACE_GAP * Math.max(line.height, height) ? ` ${item.str}` : item.str;
        line.right = Math.max(line.right, item.x + item.width);
        line.height = Math.max(line.height, height);
      }
    }
    if (item.hasEOL) end();
  }
  end();
  return lines;
}

/** A line's text with its numbers blanked, so "1/3" and "2/3" read alike. */
const shape = (text: string) => text.toLowerCase().replace(/\d+/g, '#');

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
 * Join lines a long sentence wrapped onto: the line above runs to the right
 * edge of the text, which is most of the way across the page, the next sits a
 * normal line's gap below in the same size, and does not start a new item. A
 * page of short lines, an ingredient list, has no edge to run to.
 */
function reflow(lines: Line[], pageWidth: number): string[] {
  const right = Math.max(0, ...lines.map((l) => l.right));
  const out: Line[] = [];
  for (const line of lines) {
    const prev = out.at(-1);
    const size = Math.max(prev?.height ?? 0, line.height);
    const joins =
      prev &&
      prev.right >= right - 2 * size &&
      prev.right >= FULL * pageWidth &&
      prev.y - line.y > 0 &&
      prev.y - line.y <= 1.6 * size &&
      Math.abs(prev.height - line.height) <= 0.15 * size &&
      !/:$/.test(prev.text) &&
      !NEW_ITEM.test(line.text);
    if (!joins) {
      out.push({ ...line });
      continue;
    }
    const hyphenated = /[a-z]-$/i.test(prev.text) && /^[a-z]/.test(line.text);
    prev.text += hyphenated ? line.text : ` ${line.text}`;
    prev.y = line.y;
    prev.right = line.right;
  }
  return out.map((l) => l.text);
}

/** The text of every page, in page order, one line per line of the recipe. */
export function assemblePdfText(pages: PdfPageText[]): string {
  return withoutHeaders(pages)
    .map((lines, p) => reflow(lines, pages[p]!.width))
    .filter((lines) => lines.length)
    .map((lines) => lines.join('\n'))
    .join('\n');
}

/** True when the text holds no letters at all: a scan, or only page numbers. */
export function hasNoText(text: string): boolean {
  return !/\p{L}/u.test(text);
}

const FILE_NAME = /\.(?:pdf|docx?|pages|rtf|odt|txt|html?|jpe?g|png|heic)$/i;
const UNTITLED = /^(?:untitled(?:\s+document)?|document\s*\d*)$/i;
/** " - Example Site", " | Example Site", " – Example Site" at the end of a tab title. */
const SITE_SUFFIX = /\s+[-|–—]\s+[^-|–—]+$/;

const comparable = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The PDF's own title, when it is one: not a file name or "Untitled", and
 * without a site name after it when the part before is a line of the text.
 */
export function pdfMetadataTitle(title: string | null | undefined, text: string): string | null {
  const t = title?.replace(/\s+/g, ' ').trim();
  if (!t || FILE_NAME.test(t) || UNTITLED.test(t)) return null;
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
