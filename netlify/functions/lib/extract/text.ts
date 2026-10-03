// #99: read a recipe the person pasted instead of a link. Pure: text in,
// recipes out, nothing fetched. Page source and bare JSON-LD go through the
// same tiers as a link import; plain copied text goes through a line reader
// that finds the ingredients and method blocks by their headings. Never
// empty, like extractRecipes.
import { extractRecipes } from './index';
import type { ExtractedRecipe, Step } from './types';
import { parseYield } from './values';

/** Kept in the snapshot so a later parser fix can re-read the paste. */
export const SNAPSHOT_TEXT_LIMIT = 200_000;

// A base for resolving relative image links in pasted HTML when no link was given.
const NO_PAGE = 'https://paste.invalid/';

const INGREDIENTS = /^ingredients?(?:\s+list)?$/i;
const METHOD =
  /^(?:instructions?|directions?|method|preparation|steps|how to make(?: it| this)?|cooking instructions)$/i;
// Blocks that end the method; notes are kept, the rest is dropped.
const NOTES = /^(?:(?:recipe\s+)?notes?|tips(?: and tricks)?|cook'?s notes?)$/i;
const OTHER =
  /^(?:nutrition(?:\s+(?:facts|information|info))?|equipment|video|storage|did you make this recipe\??|course|cuisine|keyword|author|calories|reviews?|comments?|related recipes?)$/i;

// Buttons, toggles and checkboxes a recipe card puts between the lines.
const NOISE = [
  /^(?:\d(?:\.\d)?x\s*)+$/i,
  /^(?:us customary|metric|us customary\s*metric)$/i,
  /^(?:print|pin|rate|save|share|email|jump to recipe|print recipe|pin recipe|rate this recipe|save recipe|cook mode|prevent your screen from going dark)$/i,
  /^(?:print recipe\s*)?(?:pin recipe\s*)?(?:rate recipe\s*)?$/i,
  /^\d+(?:\.\d+)? from \d+ (?:votes?|reviews?|ratings?)$/i,
  /^[-–—_=*•·]+$/,
];

const META =
  /^(prep|cook|cooking|total|inactive|active)?\s*(time|servings?|serves|yield|makes)\b\s*:?\s*(.*)$/i;

function heading(line: string): string {
  return line
    .replace(/^#+\s*/, '')
    .replace(/:\s*$/, '')
    .trim();
}

/** A line as written, without list markers, checkboxes or stray spacing. */
function tidy(line: string): string {
  return line
    .replace(/[   ]/g, ' ')
    .replace(/^[\s▢☐□■◻◽●•▪◦‣*\-–]+(?=\S)/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "1 hour 30 minutes", "15 mins", "1 hr 5 min", "45" to whole minutes. */
export function textMinutes(value: string): number | null {
  const hours = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i.exec(value);
  const minutes = /(\d+)\s*(?:minutes?|mins?|m)\b/i.exec(value);
  let total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
  if (!hours && !minutes) {
    const bare = /^(\d+)$/.exec(value.trim());
    total = bare ? Number(bare[1]) : 0;
  }
  return total > 0 ? Math.round(total) : null;
}

/**
 * A section label: "Sauce:" anywhere, and in the ingredients also a bare
 * "For the sauce", which no ingredient line looks like.
 */
function sectionLabel(line: string, bare: boolean): string | null {
  if (line.length > 50 || /\d/.test(line)) return null;
  if (/:$/.test(line)) return line.slice(0, -1).trim() || null;
  if (bare && /^for (?:the )?[a-z][a-z &'-]*$/i.test(line)) return line;
  return null;
}

/** A step without its number: "1. Heat", "2) Stir", "Step 3: Bake", or a bare "Step 4" line. */
const stepText = (line: string) =>
  line
    .replace(/^(?:step\s*\d{1,2}\s*[.):-]?|\d{1,2}\s*[.)])\s+(?=\S)/i, '')
    .replace(/^step\s*\d{1,2}$/i, '');

interface Meta {
  servings: number | null;
  yieldText: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
}

/** Servings and times from the lines above the ingredients. */
function readMeta(lines: string[]): Meta {
  const meta: Meta = {
    servings: null,
    yieldText: null,
    prepMinutes: null,
    cookMinutes: null,
    totalMinutes: null,
  };
  lines.forEach((line, i) => {
    const m = META.exec(line);
    if (!m) return;
    const [, kind = '', what = ''] = m;
    let value = (m[3] ?? '').trim();
    // A card often puts the label, the number and the unit on their own lines.
    if (!value) {
      value = [lines[i + 1], lines[i + 2]]
        .filter((l): l is string => !!l && /^(?:\d[\d.\s-]*|[a-z]+)$/i.test(l) && !META.test(l))
        .slice(0, 2)
        .join(' ');
      if (!/\d/.test(value)) return;
    }
    if (/time/i.test(what)) {
      const minutes = textMinutes(value);
      const k = kind.toLowerCase();
      if (k === 'prep') meta.prepMinutes ??= minutes;
      else if (k === 'cook' || k === 'cooking') meta.cookMinutes ??= minutes;
      else if (k === 'total') meta.totalMinutes ??= minutes;
    } else if (meta.servings === null) {
      const { servings, yieldText } = parseYield(value);
      meta.servings = servings;
      meta.yieldText = yieldText;
    }
  });
  return meta;
}

const empty = (title: string | null, text: string): ExtractedRecipe => ({
  confidence: 'none',
  source: 'none',
  title,
  description: null,
  ingredients: [],
  instructions: [],
  servings: null,
  yieldText: null,
  prepMinutes: null,
  cookMinutes: null,
  totalMinutes: null,
  image: null,
  keywords: [],
  recipeCuisine: [],
  recipeCategory: [],
  suitableForDiet: [],
  notes: null,
  snapshot: { text: text.slice(0, SNAPSHOT_TEXT_LIMIT) },
});

/** Plain copied text: the ingredients and method blocks found by their headings. */
export function extractPlainText(text: string): ExtractedRecipe {
  const lines = text
    .split(/\r?\n/)
    .map(tidy)
    .filter((line) => line && !NOISE.some((re) => re.test(line)));

  const start = lines.findIndex((l) => INGREDIENTS.test(heading(l)));
  const title =
    lines
      .slice(0, start === -1 ? lines.length : start)
      .find((l) => l.length <= 120 && !META.test(l) && !/^https?:\/\//i.test(l)) ?? null;
  if (start === -1) return empty(title, text);

  const ingredients: string[] = [];
  const instructions: Step[] = [];
  const notes: string[] = [];
  let block: 'ingredients' | 'method' | 'notes' | 'other' = 'ingredients';
  let section: string | undefined;

  for (const line of lines.slice(start + 1)) {
    const h = heading(line);
    if (METHOD.test(h)) {
      block = 'method';
      section = undefined;
      continue;
    }
    if (NOTES.test(h)) {
      block = 'notes';
      continue;
    }
    if (OTHER.test(h) || INGREDIENTS.test(h)) {
      // A second ingredients heading is the next recipe on the page: stop.
      if (INGREDIENTS.test(h)) break;
      block = 'other';
      continue;
    }
    if (block === 'ingredients') {
      const label = sectionLabel(line, true);
      ingredients.push(label ? `${label}:` : line);
    } else if (block === 'method') {
      const label = sectionLabel(line, false);
      if (label) {
        section = label;
        continue;
      }
      const step = stepText(line).trim();
      if (step) instructions.push(section ? { section, text: step } : { text: step });
    } else if (block === 'notes') {
      notes.push(line);
    }
  }

  if (!ingredients.some((l) => !/:$/.test(l))) return empty(title, text);

  return {
    ...empty(title, text),
    ...readMeta(lines.slice(0, start)),
    confidence: 'low',
    source: 'heuristic',
    ingredients,
    instructions,
    notes: notes.length ? notes.join('\n') : null,
  };
}

/** Pasted text that is a page's source, or a JSON-LD document, rather than copied words. */
function asHtml(text: string): string | null {
  const trimmed = text.trim();
  if (/^[[{]/.test(trimmed) && /"@type"\s*:/.test(trimmed)) {
    return `<script type="application/ld+json">${trimmed.replace(/<\//g, '<\\/')}</script>`;
  }
  if (/<(?:html|head|body|script|div|article|ul|ol|li|p|h[1-6])\b[^>]*>/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Recipes in pasted text. pageUrl is the source link the person typed, if any;
 * it only resolves relative links in pasted HTML.
 */
export function extractFromText(text: string, pageUrl: string | null): ExtractedRecipe[] {
  const html = asHtml(text);
  if (html) {
    // A link import's snapshot is the structured data; a 'none' result has
    // none, so keep the paste itself.
    return extractRecipes(html, pageUrl ?? NO_PAGE).map((r) =>
      r.snapshot == null ? { ...r, snapshot: { text: text.slice(0, SNAPSHOT_TEXT_LIMIT) } } : r,
    );
  }
  return [extractPlainText(text)];
}
