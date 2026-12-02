// Ingredient line parsing (spec 4.3, 6, 10). Pure: text in, rows out, shaped
// like recipe_ingredients so the save RPC can take them as-is.
import { parseIngredient, type Ingredient } from 'parse-ingredient';
import { convert, isMeasured, sameKind, systemOf, type UnitSystem } from '@/lib/units';
import { PREP_WORD_LIST } from './normalize';

export interface ParsedLine {
  raw_text: string;
  quantity: number | null;
  quantity_max: number | null;
  unit: string | null;
  name: string;
  prep_note: string | null;
  is_optional: boolean;
}

export interface ParsedIngredient extends ParsedLine {
  position: number;
  section: string | null;
}

// parse-ingredient's unit ids mapped to the short units lib/units.ts converts.
// Countable units (clove, can, dozen, ...) keep their id.
export const SHORT_UNIT: Record<string, string> = {
  teaspoon: 'tsp',
  tablespoon: 'tbsp',
  'fluid ounce': 'fl oz',
  ounce: 'oz',
  pound: 'lb',
  gram: 'g',
  kilogram: 'kg',
  milligram: 'mg',
  milliliter: 'ml',
  liter: 'l',
  deciliter: 'dl',
};
// Sizes describe the item, they are not something you buy by.
export const SIZE_WORDS = new Set(['large', 'medium', 'small']);

const OPTIONAL_PREFIX = /^optional\s*:\s*/i;
const OPTIONAL_PAREN = /\s*\(\s*optional\s*\)/i;
const PART_OF = /^((?:zest and )?juice|zest) of\s+/i;
const SALT_AND_PEPPER = /^salt and (?:black )?pepper\b[,\s]*/i;
const BULLET = /^[-*•]\s+/;
// "For garnish: parsley" / "For serving, lime wedges" are ingredients with a note.
const FOR_NOTE = /^(for [^,:]+)[,:]\s*(?=\S)/i;
// "1 tsp EACH garlic powder, onion powder, oregano": one amount, several ingredients.
const EACH = /^each(?:\s+of)?\s+/i;

// WP Recipe Maker (a large share of food blogs) puts the prep in a trailing
// parenthetical, sometimes nested: "1 onion (, finely chopped)",
// "500 g beef (, ground (Note 2))", "Taco sauce ((optional))". Left in place the
// parens end up glued to the name and their commas split the prep wrongly.
function takeTrailingParen(text: string): { text: string; note: string | null } {
  const trimmed = text.trimEnd();
  if (!trimmed.endsWith(')')) return { text, note: null };
  let depth = 0;
  for (let i = trimmed.length - 1; i >= 0; i--) {
    const c = trimmed[i];
    if (c === ')') depth++;
    else if (c === '(') depth--;
    if (depth === 0) {
      // A line that is nothing but a parenthetical has no name left; leave it.
      const before = trimmed.slice(0, i).trim();
      if (!before) return { text, note: null };
      // "(, minced)": the comma belongs to the sentence the site cut it out of.
      let note = trimmed
        .slice(i + 1, -1)
        .replace(/^[,\s]+/, '')
        .trim();
      // "((Note 2))": a note that is itself nothing but a parenthetical unwraps once.
      // A scan finding no note there means the parens wrap the whole thing.
      if (note.startsWith('(') && takeTrailingParen(note).note === null) {
        note = note.slice(1, -1).trim();
      }
      return { text: before, note: note || null };
    }
  }
  return { text, note: null };
}

// Recipe sites often give the same amount twice so the reader can take their
// pick: "500 g / 1 lb beef" after a slash, "3 cups (360g) flour" in brackets.
// parse-ingredient keeps the first and leaves the other in the name. Returns the
// second amount and the name left over once it is out of the way.
function takeAlternateAmount(description: string): { amount: Ingredient; rest: string } | null {
  const paren = /^\(([^)]*)\)\s*/.exec(description);
  // Reparse the line from the alternate on. parse-ingredient needs the name that
  // follows an amount before it will place the unit ("360g" alone is quantity 360
  // of nothing), so the bracket's contents are spliced in ahead of that name.
  const text = description.startsWith('/')
    ? description.slice(1)
    : paren
      ? `${paren[1]!.trim()} ${description.slice(paren[0].length)}`
      : null;
  if (text === null) return null;
  const amount = one(text);
  return amount?.quantity != null ? { amount, rest: amount.description } : null;
}

// Sites that scale recipes write an amount that fits no one unit as a sum:
// "¼ cup + 2 tbsp almond flour". parse-ingredient reads the first amount and
// leaves "+ 2 tbsp" in the name. Returns the second amount in the first's unit
// and the name left over, or null when there is no sum we can add up.
const PLUS = /^(?:\+|plus\s)\s*/i;
function takeAddedAmount(
  description: string,
  unit: string | null,
): { quantity: number; rest: string } | null {
  const plus = PLUS.exec(description);
  if (!plus) return null;
  const added = one(description.slice(plus[0].length));
  if (added?.quantity == null || added.quantity2 != null) return null;
  const addedUnit = unitOf(added);
  if (!sameKind(unit, addedUnit)) return null;
  const quantity = convert(added.quantity, addedUnit, unit);
  return quantity === null ? null : { quantity, rest: added.description };
}

// parse-ingredient calls any line starting with "For " a header, which would
// silently drop "For serving, lime wedges". A header ends with ":" or is a
// bare "For the sauce" with nothing after it.
function isHeader(text: string): boolean {
  if (FOR_NOTE.test(text)) return false;
  return one(text)?.isGroupHeader === true;
}

function one(text: string): Ingredient | undefined {
  const ing = parseIngredient(text)[0];
  if (!ing?.unitOfMeasure) return ing;
  // From 3.1 the library takes the unit written after a bracket ("1 (14 oz) can
  // black beans" → can, "(14 oz) black beans"). Put the unit back after the
  // bracket, as 3.0 returned it, so the package-size rule below sees it.
  const paren = /^\([^)]*\)/.exec(ing.description);
  if (!paren) return ing;
  const unit = ing.unitOfMeasure;
  // (?!\w), not \b: a unit like "pkg." ends in a full stop.
  const written = new RegExp(
    `${escapeRegExp(paren[0])}\\s*(${escapeRegExp(unit)})(?!\\w)`,
    'i',
  ).exec(text);
  if (!written) return ing;
  return {
    ...ing,
    unitOfMeasure: null,
    unitOfMeasureID: null,
    description: `${paren[0]} ${written[1]}${ing.description.slice(paren[0].length)}`,
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function unitOf(ing: Ingredient): string | null {
  const id = ing.unitOfMeasureID;
  if (!id || SIZE_WORDS.has(id)) return null;
  return SHORT_UNIT[id] ?? id;
}

// #116: words that say how an ingredient is prepared. The list's PREP_WORD_LIST,
// plus words that only mean prep after the name: "boneless chicken thighs" and
// "cooked rice" are things to buy, "chicken breasts boneless & skinless" is not.
export const PREP_AFTER_NAME: readonly string[] = [
  ...PREP_WORD_LIST,
  ...['boneless', 'skinless', 'uncooked', 'cooked', 'cracked', 'juiced', 'zested'],
  ...['trimmed', 'rinsed', 'drained', 'divided', 'sifted', 'beaten', 'room-temperature'],
  ...['cut', 'shredded', 'ground', 'toasted', 'loosely', 'firmly'],
];
const PREP = new Set(PREP_AFTER_NAME);
// What may follow a prep word in a note: more prep, "and", a size or a number.
const NOTE_WORD = new Set(['and', '&', 'or', 'then', 'very', 'thin', 'thick', 'fine', 'small']);
const NOTE_SIZE = /^(?:medium|large|lengthwise|crosswise|diagonally|inch(?:es)?|[\d¼½¾⅓⅔⅛]\S*)$/;
const JOINS = new Set(['and', '&', 'or', 'then']);
// A preposition ends the check: "sliced into halfmoons", "cooked according to ...".
const NOTE_PREPOSITION = new Set([
  ...['into', 'in', 'to', 'for', 'from', 'with', 'on', 'at', 'until', 'according', 'as', 'if'],
]);

/**
 * #116: prep written after the name with no comma: "carrots sliced into
 * halfmoons", "black pepper freshly cracked". The note starts at the first prep
 * word after the name's own leading ones ("chopped fresh parsley" stays whole),
 * and only where the rest reads as prep: prep words, "and", a size, a number, any
 * "-ed" word after an "and" ("peeled and deveined"), or a preposition and then
 * anything. "frozen chopped spinach" has a noun after "chopped", so it is a name.
 */
function trailingPrep(phrase: string): { name: string; prep: string } | null {
  const words = phrase.split(/\s+/);
  const bare = words.map((w) => w.toLowerCase().replace(/[.;:]+$/, ''));
  const noteWord = (w: string, i: number) =>
    PREP.has(w) ||
    NOTE_WORD.has(w) ||
    NOTE_SIZE.test(w) ||
    (w.endsWith('ed') && JOINS.has(bare[i - 1]!));
  let k = 0;
  while (k < bare.length && PREP.has(bare[k]!)) k++;
  for (k++; k < bare.length; k++) {
    // A clause has begun ("parsley to yield 2 tablespoons chopped"): no cut inside it.
    if (NOTE_PREPOSITION.has(bare[k]!)) return null;
    if (!PREP.has(bare[k]!)) continue;
    // "tuna packed in water" and "tomatoes packed in oil" are what to buy.
    if (bare[k] === 'packed' && bare[k + 1] === 'in') return null;
    let end = k;
    while (end < bare.length && noteWord(bare[end]!, end)) end++;
    if (end === bare.length || NOTE_PREPOSITION.has(bare[end]!)) {
      return { name: words.slice(0, k).join(' '), prep: words.slice(k).join(' ') };
    }
  }
  return null;
}

// Splits "name, prep, more prep" and pulls an "optional" note out of the prep.
function splitDescription(description: string) {
  const [first = '', ...rest] = description.split(',').map((s) => s.trim());
  const trailing = trailingPrep(first);
  const name = trailing?.name ?? first;
  const notes = [trailing?.prep ?? '', ...rest].filter(Boolean);
  const optional = notes.some((n) => /^optional$/i.test(n));
  const prep = notes.filter((n) => !/^optional$/i.test(n)).join(', ');
  return { name, prep: prep || null, optional };
}

/** Parses one line. Returns [] for a section header, two rows for "salt and pepper". */
export function parseIngredientLine(line: string, system: UnitSystem = 'us'): ParsedLine[] {
  const raw = line.trim();
  let text = raw.replace(BULLET, '');
  if (!text) return [];

  if (isHeader(text)) return [];

  const trailing = takeTrailingParen(text);
  text = trailing.text;
  const parenNote = trailing.note;

  let forNote: string | null = null;
  const forMatch = FOR_NOTE.exec(text);
  if (forMatch) {
    forNote = forMatch[1]!.trim().toLowerCase();
    text = text.slice(forMatch[0].length);
  }

  let optional = false;
  if (OPTIONAL_PREFIX.test(text)) {
    optional = true;
    text = text.replace(OPTIONAL_PREFIX, '');
  }
  if (OPTIONAL_PAREN.test(text)) {
    optional = true;
    text = text.replace(OPTIONAL_PAREN, '');
  }
  const isOptionalNote = parenNote !== null && /^optional$/i.test(parenNote);
  if (isOptionalNote) optional = true;

  const saltAndPepper = SALT_AND_PEPPER.exec(text);
  if (saltAndPepper) {
    const prep =
      [text.slice(saltAndPepper[0].length).trim(), isOptionalNote ? '' : (parenNote ?? '')]
        .filter(Boolean)
        .join(', ') || null;
    return ['salt', 'pepper'].map((name) => ({
      raw_text: raw,
      quantity: null,
      quantity_max: null,
      unit: null,
      name,
      prep_note: prep,
      is_optional: optional,
    }));
  }

  // "juice of 1 lemon": parse what follows, keep "juice of" as the prep.
  let partOf: string | null = null;
  const partMatch = PART_OF.exec(text);
  if (partMatch) {
    partOf = partMatch[0].trim();
    text = text.slice(partMatch[0].length);
  }

  const ing = one(text);
  if (!ing) return [];
  let quantity = ing.quantity;
  let quantityMax = ing.quantity2;
  let unit = unitOf(ing);
  let description = ing.description;
  const notes: string[] = [];

  // "1 (14 oz) can black beans": the size goes to the note, the unit after it counts.
  const paren = /^\(([^)]*)\)\s*/.exec(description);
  if (paren && quantity !== null && !unit) {
    notes.push(paren[1]!.trim());
    const after = one(`1 ${description.slice(paren[0].length)}`);
    if (after && unitOf(after)) {
      unit = unitOf(after);
      description = after.description;
    } else {
      description = description.slice(paren[0].length);
    }
  }
  // The sum comes before a bracketed alternate ("1 cup plus 1 Tbsp. (200 g) flour")
  // or after it ("1 cup (120 g) plus 2 tablespoons flour"), so it is tried on both sides.
  const addSum = () => {
    const added =
      quantity !== null && quantityMax === null ? takeAddedAmount(description, unit) : null;
    if (!added) return;
    quantity = Math.round((quantity! + added.quantity) * 1000) / 1000;
    description = added.rest;
  };
  addSum();
  // Given the amount in both systems, keep the one the user reads in (spec 4.7).
  // The site's own pairing beats converting: "500 g / 1 lb" is the author's
  // shopping number, where converting 500 g ourselves would render 1.1 lb.
  const alternate = quantity !== null && isMeasured(unit) ? takeAlternateAmount(description) : null;
  const altUnit = alternate && unitOf(alternate.amount);
  // Two measured units in different systems is the same amount said twice. A
  // bracket holding anything else ("(2 packets)", "(Note 2)") is left alone.
  if (alternate && isMeasured(altUnit) && systemOf(altUnit) !== systemOf(unit)) {
    if (systemOf(altUnit) === system) {
      quantity = alternate.amount.quantity;
      quantityMax = alternate.amount.quantity2;
      unit = altUnit;
    }
    // Either way the amount we did not take is a duplicate, not part of the name.
    description = alternate.rest;
  }
  // ponytail: reading in metric, "(120 g)" is taken and a tablespoon cannot be added
  // to grams, so that line keeps "plus ..." in its name; needs densities to fix.
  addSum();

  if (ing.unitOfMeasureID && SIZE_WORDS.has(ing.unitOfMeasureID)) {
    description = `${ing.unitOfMeasure} ${description}`;
  }

  if (EACH.test(description)) {
    const shared = {
      raw_text: raw,
      quantity,
      quantity_max: quantityMax,
      unit,
      prep_note: isOptionalNote ? null : parenNote,
      is_optional: optional,
    };
    const names = description
      .replace(EACH, '')
      .split(/,|\band\b/)
      .map((n) => n.trim())
      .filter(Boolean);
    if (names.length) return names.map((name) => ({ ...shared, name }));
  }

  // "to taste" or "or to taste" at the end of the description is prep, not name.
  const toTaste = /(?:^|[,\s]+)((?:or\s+)?to taste)$/i.exec(description);
  if (toTaste?.index) description = `${description.slice(0, toTaste.index)}, ${toTaste[1]}`;

  const split = splitDescription(description);
  if (partOf) notes.unshift(partOf);
  if (split.prep) notes.push(split.prep);
  if (parenNote && !isOptionalNote) notes.push(parenNote);
  if (forNote) notes.push(forNote);

  return [
    {
      raw_text: raw,
      quantity,
      quantity_max: quantityMax,
      unit,
      name: split.name || raw,
      prep_note: notes.length ? notes.join(', ') : null,
      is_optional: optional || split.optional,
    },
  ];
}

/** Parses a textarea or an import's ingredient list. Header lines set the section. */
export function parseIngredients(
  input: string | string[],
  system: UnitSystem = 'us',
): ParsedIngredient[] {
  const lines = Array.isArray(input) ? input : input.split(/\r?\n/);
  const out: ParsedIngredient[] = [];
  let section: string | null = null;
  for (const line of lines) {
    const text = line.trim().replace(BULLET, '');
    if (!text) continue;
    if (isHeader(text)) {
      section = text.replace(/:\s*$/, '').trim() || null;
      continue;
    }
    for (const parsed of parseIngredientLine(line, system)) {
      out.push({ ...parsed, position: out.length, section });
    }
  }
  return out;
}
