// Ingredient name normalization (spec 4.7 step 2, 10). Pure: the catalog is
// passed in as plain data, so callers load it once and reuse the index.

export interface CatalogAliases {
  canonical_name: string;
  aliases: string[];
}

/** Singular form of the phrase's last word -> canonical_name. */
export type AliasIndex = Map<string, string>;

// Words that end in "s" but are already singular, or have no singular.
const INVARIANT = new Set([
  'hummus',
  'couscous',
  'asparagus',
  'molasses',
  'grits',
  'swiss',
  'bass',
  'citrus',
  'series',
  'oats',
  'brussels',
]);
const IRREGULAR: Record<string, string> = {
  leaves: 'leaf',
  halves: 'half',
  loaves: 'loaf',
  knives: 'knife',
  cookies: 'cookie',
  pies: 'pie',
  ties: 'tie',
};

function singularWord(word: string): string {
  if (INVARIANT.has(word) || word.length <= 3) return word;
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('oes')) return word.slice(0, -2);
  if (/(ch|sh|ss|x|z)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('ss') || word.endsWith('us') || word.endsWith('is')) return word;
  if (word.endsWith('s')) return word.slice(0, -1);
  return word;
}

/** Singularizes the last word of a lowercase phrase: "green onions" -> "green onion". */
export function singularize(phrase: string): string {
  const words = phrase.split(' ');
  const last = words.pop() ?? '';
  return [...words, singularWord(last)].join(' ');
}

// Prep words that describe how an ingredient is cut or handled, not what to
// buy. "ground", "shredded", and "smoked" stay: they change the product.
const PREP_WORDS = new Set([
  'chopped',
  'diced',
  'minced',
  'sliced',
  'grated',
  'crushed',
  'peeled',
  'seeded',
  'cubed',
  'halved',
  'quartered',
  'julienned',
  'softened',
  'melted',
  'packed',
  'fresh',
  'freshly',
  'finely',
  'thinly',
  'roughly',
  'coarsely',
  'lightly',
]);

// Words that say how big something is, or what it comes in, and so are no part of
// what to buy. The grocery list drops them from the front of a name (#83);
// recipes keep them. "whole", "ground", "smoked" and "shredded" change the
// product and stay. Packaging words are matched by their singular form, so
// "cloves" and "bunches" count. The migration that merges the catalog keeps its
// own copy of these lists; listNameSql.test.ts holds the two together. The
// parser has a narrower SIZE_WORDS of its own (parse.ts), for what must not be
// read as a unit; parse.test.ts holds it inside this one.
export const LEADING_SIZE_WORDS: readonly string[] = [
  'small',
  'medium',
  'large',
  'jumbo',
  'extra-large',
];
// A size word in front of one of these names a variety, not a size: "medium
// grain rice", "large curd cottage cheese", "small shells". Matched by singular.
export const VARIETY_NOUNS: readonly string[] = ['grain', 'curd', 'shell', 'flake'];
export const PACKAGING_WORDS: readonly string[] = [
  'bunch',
  'head',
  'crown',
  'stick',
  'block',
  'jar',
  'can',
  'package',
  'bag',
  'clove',
];
/** The prep words, for the migration's copy of the rule. */
export const PREP_WORD_LIST: readonly string[] = [...PREP_WORDS];

function clean(name: string): string {
  return name
    .toLowerCase()
    .split(',')[0]!
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripPrep(phrase: string): string {
  const words = phrase.split(' ');
  while (words.length > 1 && PREP_WORDS.has(words[0]!)) words.shift();
  return words.join(' ');
}

export function buildAliasIndex(catalog: CatalogAliases[]): AliasIndex {
  const index: AliasIndex = new Map();
  for (const row of catalog) {
    for (const term of [row.canonical_name, ...row.aliases]) {
      index.set(singularize(clean(term)), row.canonical_name);
    }
  }
  return index;
}

/**
 * lowercase, trim, drop prep, singularize, then map an alias to its canonical
 * name. A name the catalog does not know comes back cleaned and singular.
 */
export function normalizeName(name: string, index: AliasIndex): string {
  const cleaned = singularize(clean(name));
  const aliased = index.get(cleaned);
  if (aliased) return aliased;
  const stripped = stripPrep(cleaned);
  return index.get(stripped) ?? stripped;
}

/**
 * The key for a name someone typed as what to buy (#73): lowercase, singular,
 * an alias mapped to its canonical name. Unlike `normalizeName` it keeps prep,
 * size and packaging words, because a typed name is a product: "Crushed
 * tomatoes" must not merge into, or re-file, plain tomatoes.
 */
export function typedNameKey(name: string, index: AliasIndex): string {
  const cleaned = singularize(clean(name));
  return index.get(cleaned) ?? cleaned;
}

const isSize = (word: string) => LEADING_SIZE_WORDS.includes(word);
const isVariety = (word: string | undefined) =>
  word !== undefined && VARIETY_NOUNS.includes(singularize(word));
const packagingOf = (word: string) => {
  const singular = singularize(word);
  return PACKAGING_WORDS.includes(singular) ? singular : null;
};

/**
 * Leading size and packaging words, off the front of a cleaned, lowercase name:
 * "small bunch cilantro" -> cilantro, packaged as a bunch; "can of tomatoes" ->
 * tomatoes. At least one word is always left, a size in front of a variety
 * noun stays ("medium grain rice"), and the first packaging word seen is
 * returned.
 */
function stripSizeAndPackaging(cleaned: string): { rest: string; packaging: string | null } {
  const words = cleaned.split(' ');
  let packaging: string | null = null;
  while (words.length > 1) {
    const first = words[0]!;
    if (first === 'extra' && words[1] === 'large' && words.length > 2 && !isVariety(words[2])) {
      words.splice(0, 2);
    } else if (isSize(first) && !isVariety(words[1])) {
      words.shift();
    } else if (packagingOf(first)) {
      packaging ??= packagingOf(first);
      words.shift();
      // "small bunch of cilantro": the "of" goes with the packaging.
      if (words.length > 1 && words[0] === 'of') words.shift();
    } else {
      break;
    }
  }
  return { rest: words.join(' '), packaging };
}

/** Whether a name starts with a size or packaging word, which the list drops and a recipe keeps. */
export function hasSizeOrPackaging(name: string): boolean {
  return stripSizeAndPackaging(clean(name)).rest !== clean(name);
}

/**
 * The name the grocery list merges and files an item under (#83): size and
 * packaging words are dropped from the front, then everything `normalizeName`
 * does (prep, plurals, catalog aliases). "medium carrots" and "carrots" are
 * both `carrot`. `packaging` is the word that was dropped, if there was one:
 * the list uses it as the unit of a line that has none ("1 small bunch
 * cilantro" is one bunch). Recipes never use this; they keep what they say.
 */
export function normalizeListName(
  name: string,
  index: AliasIndex,
): { name: string; packaging: string | null } {
  const { rest, packaging } = stripSizeAndPackaging(clean(name));
  return { name: normalizeName(rest, index), packaging };
}
