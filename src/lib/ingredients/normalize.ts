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
