// #99: read a recipe the person pasted instead of a link. Pure: text in,
// recipes out, nothing fetched. Page source and bare JSON-LD go through the
// same tiers as a link import; plain copied text goes through a line reader
// that finds the ingredients and method blocks by their headings. Never
// empty, like extractRecipes.
import { heading, INGREDIENTS, METHOD, NOTES, OTHER } from './headings';
import { emptyRecipe, extractRecipes, jsonLdAsHtml } from './index';
import type { ExtractedRecipe, Step } from './types';
import { parseYield } from './values';

/** Kept in the snapshot so a later parser fix can re-read the paste. */
export const SNAPSHOT_TEXT_LIMIT = 200_000;

// A base for resolving relative image links in pasted HTML when no link was given.
const NO_PAGE = 'https://paste.invalid/';

// Buttons, toggles and checkboxes a recipe card puts between the lines.
const NOISE = [
  /^(?:\d(?:\.\d)?x\s*)+$/i,
  /^(?:us customary|metric|us customary\s*metric)$/i,
  /^(?:print|pin|rate|save|share|email|jump to recipe|print recipe|pin recipe|rate this recipe|save recipe|cook mode|prevent your screen from going dark)$/i,
  /^(?:print recipe\s*)?(?:pin recipe\s*)?(?:rate recipe\s*)?$/i,
  /^\d+(?:\.\d+)? from \d+ (?:votes?|reviews?|ratings?)$/i,
  /^[-–—_=*•·]+$/,
];

/** A cost a recipe card prints after an ingredient (Budget Bytes): ", $0.17", " $2.57*". */
const PRICE = /,?\s*\$\d+(?:\.\d{1,2})?\**$/;

const META =
  /^(prep|cook|cooking|total|inactive|active)?\s*(time|servings?|serves|yield|makes)\b\s*:?\s*(.*)$/i;

/** A line as written, without list markers, checkboxes or stray spacing. */
function tidy(line: string): string {
  return line
    .replace(/^[\s▢☐□■◻◽●•▪◦‣*\-–]+(?=\S)/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "1 hour 30 minutes", "15 mins", "1 hr 5 min", "45" to whole minutes. */
export function textMinutes(value: string): number | null {
  const hours = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)(?![a-z])/i.exec(value);
  const minutes = /(\d+)\s*(?:minutes?|mins?|m)(?![a-z])/i.exec(value);
  let total = (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
  if (!hours && !minutes) {
    const bare = /^(\d+)$/.exec(value.trim());
    total = bare ? Number(bare[1]) : 0;
  } else if (hours && !minutes) {
    // "1 hr 30": the number after the hours is minutes.
    const rest = /^\s*(\d+)\s*$/.exec(value.slice(hours.index + hours[0].length));
    if (rest) total += Number(rest[1]);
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

/** A step that says its number: "1. Heat", "2) Stir", "Step 3: Bake", "Step 4". */
const NUMBERED = /^(?:step\s*\d{1,2}\b|\d{1,2}\s*[.)]\s)/i;
const AMOUNT = /^[\d¼½¾⅓⅔⅛⅜⅝⅞]/;

/** Words of an amount that the ingredient list may not repeat: "1 tsp salt" under a list's "salt". */
const UNIT_WORD =
  /^(?:tsps?|teaspoons?|tbsps?|tablespoons?|cups?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|liters?|litres?|fl|pkgs?|packages?|cans?|cloves?|pinch|dash|small|medium|large)$/;

/**
 * "1 tsp salt" under a step on a meal-kit card: the step's own share of an
 * ingredient the list already has. An amount, not a sentence, and every word
 * from the ingredient list or an amount's unit. "200C and bake the rice" has
 * words of its own, so it is part of a step.
 */
function stepIngredient(line: string, ingredientWords: Set<string>): boolean {
  if (!AMOUNT.test(line) || /[.!?]$/.test(line)) return false;
  const words = line.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.length > 0 && words.every((w) => ingredientWords.has(w) || UNIT_WORD.test(w));
}

/** A servings or time line: a label alone, or a label with a number. "Makes a great lunch" is not one. */
function metaMatch(line: string): RegExpExecArray | null {
  const m = META.exec(line);
  if (!m) return null;
  const value = (m[3] ?? '').trim();
  return !value || /\d/.test(value) ? m : null;
}

// A piece of a value a card put on its own line: "10", "minutes", "10 minutes", "4 people".
const VALUE_PIECE = /^(?:\d[\d.\s-]*[a-z]*|[a-z]+)$/i;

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
    // "35 minutes | 4 servings": a card's count before its label.
    const count =
      /(?:^|\s[|·•]\s+)(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s+(?:servings?|portions?)\b/i.exec(line);
    if (count && meta.servings === null)
      ({ servings: meta.servings, yieldText: meta.yieldText } = parseYield(count[1]!));
    const m = metaMatch(line);
    if (!m) return;
    const [, kind = '', what = ''] = m;
    let value = (m[3] ?? '').trim();
    // A card often puts the label, the number and the unit on their own lines.
    if (!value) {
      const pieces: string[] = [];
      for (const next of lines.slice(i + 1, i + 5)) {
        if (!VALUE_PIECE.test(next) || META.test(next)) break;
        pieces.push(next);
      }
      value = pieces.join(' ');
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

const empty = (title: string | null, text: string): ExtractedRecipe =>
  emptyRecipe(title, { text: text.slice(0, SNAPSHOT_TEXT_LIMIT) });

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
      .find((l) => l.length <= 120 && !metaMatch(l) && !/^https?:\/\//i.test(l)) ?? null;
  if (start === -1) return empty(title, text);

  const ingredients: string[] = [];
  const instructions: Step[] = [];
  const notes: string[] = [];
  let block: 'ingredients' | 'method' | 'notes' | 'other' = 'ingredients';
  let section: string | undefined;
  /** The method numbers its steps, so a line without a number goes on with the step above. */
  let numbered = false;
  /** A bare "Step 4" line was read: the next line is that step. */
  let opened = false;
  let ingredientWords = new Set<string>();
  // Takes back the last line read, which turns out to be the next recipe's title.
  let undoLast = () => {};

  for (const line of lines.slice(start + 1)) {
    const h = heading(line);
    if (METHOD.test(h)) {
      block = 'method';
      section = undefined;
      ingredientWords = new Set(
        ingredients
          .join(' ')
          .toLowerCase()
          .split(/[^a-z]+/),
      );
      undoLast = () => {};
      continue;
    }
    if (NOTES.test(h)) {
      block = 'notes';
      undoLast = () => {};
      continue;
    }
    if (INGREDIENTS.test(h)) {
      // A second ingredients heading is the next recipe on the page, and the
      // line just before it was that recipe's title: stop.
      undoLast();
      break;
    }
    if (OTHER.test(h)) {
      block = 'other';
      undoLast = () => {};
      continue;
    }
    undoLast = () => {};
    if (block === 'ingredients') {
      const label = sectionLabel(line, true);
      ingredients.push(label ? `${label}:` : line.replace(PRICE, ''));
      undoLast = () => void ingredients.pop();
    } else if (block === 'method') {
      const label = sectionLabel(line, false);
      if (label) {
        section = label;
        continue;
      }
      const isNumbered = NUMBERED.test(line);
      const last = instructions.at(-1);
      if (isNumbered) numbered = true;
      else if (numbered && !opened && last) {
        // #102: a step that wrapped, or the step's own ingredients, which the
        // list already has.
        if (stepIngredient(line, ingredientWords)) continue;
        const before = last.text;
        last.text = `${before} ${line}`;
        undoLast = () => void (last.text = before);
        continue;
      }
      const step = stepText(line).trim();
      opened = isNumbered && !step;
      if (step) {
        instructions.push(section ? { section, text: step } : { text: step });
        undoLast = () => void instructions.pop();
      }
    } else if (block === 'notes') {
      notes.push(line);
      undoLast = () => void notes.pop();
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
    return jsonLdAsHtml(trimmed);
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
