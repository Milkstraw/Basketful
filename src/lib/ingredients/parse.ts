// Ingredient line parsing (spec 4.3, 6, 10). Pure: text in, rows out, shaped
// like recipe_ingredients so the save RPC can take them as-is.
import { parseIngredient, type Ingredient } from 'parse-ingredient';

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
const SHORT_UNIT: Record<string, string> = {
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
const SIZE_WORDS = new Set(['large', 'medium', 'small']);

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

// "500 g / 1 lb beef", "1/4 cup / 65ml water": the same amount twice, metric and
// imperial. parse-ingredient takes the first and leaves "/ 1 lb beef" as the name.
function dropAlternateMeasure(description: string): string {
  if (!description.startsWith('/')) return description;
  const alt = one(description.slice(1));
  return alt && alt.quantity !== null && unitOf(alt) ? alt.description : description;
}

// parse-ingredient calls any line starting with "For " a header, which would
// silently drop "For serving, lime wedges". A header ends with ":" or is a
// bare "For the sauce" with nothing after it.
function isHeader(text: string): boolean {
  if (FOR_NOTE.test(text)) return false;
  return one(text)?.isGroupHeader === true;
}

function one(text: string): Ingredient | undefined {
  return parseIngredient(text)[0];
}

function unitOf(ing: Ingredient): string | null {
  const id = ing.unitOfMeasureID;
  if (!id || SIZE_WORDS.has(id)) return null;
  return SHORT_UNIT[id] ?? id;
}

// Splits "name, prep, more prep" and pulls an "optional" note out of the prep.
function splitDescription(description: string) {
  const [name = '', ...rest] = description.split(',').map((s) => s.trim());
  const notes = rest.filter(Boolean);
  const optional = notes.some((n) => /^optional$/i.test(n));
  const prep = notes.filter((n) => !/^optional$/i.test(n)).join(', ');
  return { name, prep: prep || null, optional };
}

/** Parses one line. Returns [] for a section header, two rows for "salt and pepper". */
export function parseIngredientLine(line: string): ParsedLine[] {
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
  let unit = unitOf(ing);
  let description = dropAlternateMeasure(ing.description);
  const notes: string[] = [];

  // "1 (14 oz) can black beans": the size goes to the note, the unit after it counts.
  const paren = /^\(([^)]*)\)\s*/.exec(description);
  if (paren && ing.quantity !== null && !unit) {
    notes.push(paren[1]!.trim());
    const after = one(`1 ${description.slice(paren[0].length)}`);
    if (after && unitOf(after)) {
      unit = unitOf(after);
      description = after.description;
    } else {
      description = description.slice(paren[0].length);
    }
  }
  if (ing.unitOfMeasureID && SIZE_WORDS.has(ing.unitOfMeasureID)) {
    description = `${ing.unitOfMeasure} ${description}`;
  }

  if (EACH.test(description)) {
    const shared = {
      raw_text: raw,
      quantity: ing.quantity,
      quantity_max: ing.quantity2,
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

  // "to taste" at the end of the description is prep, not name.
  const toTaste = /[,\s]+to taste$/i.exec(description);
  if (toTaste) description = `${description.slice(0, toTaste.index)}, to taste`;

  const split = splitDescription(description);
  if (partOf) notes.unshift(partOf);
  if (split.prep) notes.push(split.prep);
  if (parenNote && !isOptionalNote) notes.push(parenNote);
  if (forNote) notes.push(forNote);

  return [
    {
      raw_text: raw,
      quantity: ing.quantity,
      quantity_max: ing.quantity2,
      unit,
      name: split.name || raw,
      prep_note: notes.length ? notes.join(', ') : null,
      is_optional: optional || split.optional,
    },
  ];
}

/** Parses a textarea or an import's ingredient list. Header lines set the section. */
export function parseIngredients(input: string | string[]): ParsedIngredient[] {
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
    for (const parsed of parseIngredientLine(line)) {
      out.push({ ...parsed, position: out.length, section });
    }
  }
  return out;
}
