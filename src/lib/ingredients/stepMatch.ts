// #74: which ingredients each recipe step uses. Pure: the steps, the stored
// ingredient rows and the catalog go in, a list per step comes out. Worked out
// every time a recipe is shown, so nothing in the database changes.
// Rules: docs/specs/74-step-ingredients.md. Each one is tested in stepMatch.test.ts.
import { parseIngredientLine } from './parse';
import { buildAliasIndex, normalizeName, singularize } from './normalize';

export interface MatchIngredient {
  name: string;
  raw_text: string | null;
}
export interface MatchCatalogRow {
  canonical_name: string;
  aliases: string[];
  category: string | null;
}
export interface StepIngredient {
  /** Index into the ingredients passed in. */
  index: number;
  /** The name as the recipe card wrote it. */
  label: string;
  /** use: the step uses it. mention: no step uses it, but this one names it. */
  role: 'use' | 'mention';
  /** True at the first step that uses it (or, if none does, mentions it). */
  showAmount: boolean;
}
export interface StepMatches {
  /** One list per step, in the order the cook reads them. */
  steps: StepIngredient[][];
  /** Ingredients no step uses or mentions, in card order. */
  alsoNeeded: { index: number; label: string }[];
}

// ---------------------------------------------------------------- word lists

// Rule 2: size, grade, packaging and prep words describe an ingredient; they are
// dropped from its name before matching.
const DESCRIBING = new Set(
  (
    'small medium large extra jumbo mini big thick thin bunch can canned jar jarred package packaged ' +
    'packet bag box container carton tin bottle natural virgin boneless skinless fresh freshly whole ' +
    'shredded crumbled pitted cooked raw ripe frozen thawed dried dry organic unsalted salted low ' +
    'sodium reduced fat free lean plain unsweetened sweetened pure finely coarsely roughly thinly ' +
    'lightly packed softened melted chopped diced minced sliced grated shaved cubed halved quartered ' +
    'peeled seeded deveined trimmed rinsed drained divided optional plus additional about ' +
    'approximately crushed'
  ).split(' '),
);

// Rule 4: parts of an ingredient, never an ingredient alone.
const GENERIC = new Set(
  (
    'root breast thigh clove juice piece leg wing drumstick fillet stalk rib stem leaf head bulb ' +
    'sprig pod zest slice wedge chunk strip half cube floret stick kernel ear cob seed flake rind ' +
    'peel skin bone'
  ).split(' '),
);

// Rule 5: words that are never an ingredient on their own.
const NEVER_ALONE = new Set(
  (
    'to of and or the a an each choice taste for with in on other more baking cooking red white green brown black ' +
    'tsp tbsp cup oz lb g ml golden yellow purple dark light sweet hot sharp toasted roasted smoked crispy baby italian greek ' +
    'mild spicy ground mixed special table sea kosher grain sauce vegetable'
  ).split(' '),
);
const FILLER = new Set(
  'to of and or the a an each choice taste for with in on other more'.split(' '),
);

// Rule 7a: kitchen shorthand the catalog is unlikely to carry.
const SHORTHAND = [['mayonnaise', 'mayo']];

// #85: names for one ingredient. Each group is one thing; any member found in an
// ingredient's name also names it by every other member. The catalog stays the
// place for household-specific names (and, as owner-edited aliases, always
// counts as the exact name); this is a small built-in table, not a thesaurus.
const SYNONYMS = [
  ['green onion', 'scallion', 'spring onion'],
  ['cilantro', 'coriander', 'coriander leaves'],
  ['chickpea', 'garbanzo', 'garbanzo bean'],
  ['bell pepper', 'capsicum', 'sweet pepper'],
  ['zucchini', 'courgette'],
  ['eggplant', 'aubergine'],
  ['powdered sugar', "confectioners' sugar", 'icing sugar'],
  ['arugula', 'rocket'],
  ['heavy cream', 'double cream', 'whipping cream'],
  ['shrimp', 'prawn'],
  // Spellings. Accents fold away before matching (é -> e, ñ -> n), which covers
  // jalapeño/jalapeno, sauté/saute and purée/puree. The plural forms are here
  // because "chilies" and "chillies" singularize to "chily" and "chilly".
  ['chili', 'chile', 'chilli', 'chilis', 'chily', 'chilly'],
  ['yogurt', 'yoghurt'],
];

// Rules 2 and 5 of "uses vs points at": a pointer word between the verb and
// the name says the name is something already there.
const POINTERS = new Set(
  (
    'with of to into in over onto on from until once when while after before for under around ' +
    'beside between'
  ).split(' '),
);
const OPENERS = new Set('once when while after before until as if'.split(' '));
const WITH_VERBS = new Set(
  'season drizzle sprinkle top rub coat brush dust garnish toss serve fill stuff spread finish'.split(
    ' ',
  ),
);
const PARTICLES = new Set(['in', 'out', 'up']);
const PART_WORDS = new Set(
  (
    'half quarter third rest remainder end layer bit handful pinch dash splash drizzle all some ' +
    'most part portion cup teaspoon tablespoon tsp tbsp ounce oz pound lb gram g ml liter quart ' +
    'pint gallon can clove slice piece stick sprig bunch head'
  ).split(' '),
);

const VERBS = new Set(
  (
    'add stir mix whisk combine toss season top place peel mince cut juice zest chop dice slice grate ' +
    'shred crush press mash blend puree pour drizzle sprinkle rub coat brush dust garnish serve fill ' +
    'stuff spread finish fold beat cream sift measure marinate soak dip dredge bread sear saute fry ' +
    'cook heat warm melt simmer boil bring reduce deglaze braise roast bake broil grill steam roll ' +
    'wrap layer arrange scatter squeeze shake pat trim rinse drain mound dollop swirl tear rip ' +
    'crumble smash pulse process grind toast brown caramelize return transfer remove put let allow ' +
    'keep reserve set save cover uncover turn flip continue repeat taste adjust check use take lay ' +
    'lower incorporate stir-fry core pit seed cube julienne halve quarter split open scoop spoon ' +
    'ladle divide separate break crack lightly mix-in dress glaze baste score stack sandwich ' +
    'thread skewer peel top cool chill freeze thaw refrigerate rest sit stand cream mash'
  ).split(' '),
);
// Verbs that are also nouns count only where a command can start.
const NOUN_VERBS = new Set(
  (
    'juice zest top seed core pit dice peel slice layer heat spread cut cube chop wedge season ' +
    'rub glaze press cream bread fry toast brown dip wrap roll steam stack split rest sit turn set ' +
    'cover fill finish mash dust dress score divide'
  ).split(' '),
);
const CUT_VERBS = new Set('dice slice chop cube mince cut'.split(' '));
const CUT_SIZES = new Set('small large fine coarse rough thin thick medium bite'.split(' '));

// ------------------------------------------------------------------- helpers

const FRACTION_CHARS = '¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞';

interface Tok {
  /** Lowercase word as written, or the punctuation mark. */
  w: string;
  /** Singular form of a word; '' for punctuation. */
  base: string;
  punct: boolean;
}

function tokenize(text: string): Tok[] {
  const lower = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/-/g, ' ');
  const found = lower.match(/[\p{L}\p{N}¼-¾⅐-⅞]+(?:['.][\p{L}\p{N}]+)*|[.,;:!?()[\]/]/gu) ?? [];
  return found.map((w) => {
    const punct = !/[\p{L}\p{N}]/u.test(w) && !FRACTION_CHARS.includes(w[0]!);
    return { w, base: punct ? '' : singularize(w.replace(/'s$/, '')), punct };
  });
}

/** The words of a name: singular, with the describing words dropped (rule 2). */
function nameWords(name: string): string[] {
  const all = tokenize(name)
    .filter((t) => !t.punct && !/^[\d¼-¾⅐-⅞]/.test(t.w))
    .map((t) => t.base);
  const kept = all.filter((w) => !DESCRIBING.has(w));
  return kept.length ? kept : all;
}

const isAllGeneric = (words: string[]) => words.every((w) => GENERIC.has(w));
/** The name with its generic words taken out ("chicken breast" -> "chicken"). */
const coreOf = (words: string[]) => {
  const core = words.filter((w) => !GENERIC.has(w));
  return core.length ? core : words;
};

/** Rules 4 and 5: a single word that cannot stand for an ingredient by itself. */
function cannotStandAlone(word: string, phrase: string[]): boolean {
  return NEVER_ALONE.has(word) || (GENERIC.has(word) && !isAllGeneric(phrase));
}

interface Phrase {
  words: string[];
  /** Reached through the synonym table, not the name as written (#85). */
  variant: boolean;
}

interface RunInfo {
  ing: number;
  /** The run is the ingredient's whole name (or its name less generic words). */
  whole: boolean;
  /** The run ends on the ingredient's main noun. */
  main: boolean;
  /** The run is in a name as written, not only through a synonym (#85). */
  exact: boolean;
}

interface Prepared {
  card: string;
  group: string;
  phrases: Phrase[];
  category: string | null;
}

/** The name as the card wrote it: raw_text without its amount and unit (#74 decision 8). */
export function cardName(row: MatchIngredient): string {
  const stored = row.name.trim();
  if (!row.raw_text) return stored;
  const parsed = parseIngredientLine(row.raw_text);
  const ours = nameWords(stored).join(' ');
  const same = parsed.find((p) => nameWords(p.name).join(' ') === ours);
  const pick = same ?? (parsed.length === 1 ? parsed[0] : undefined);
  return pick?.name.trim() || stored;
}

const plain = (text: string) =>
  tokenize(text)
    .filter((t) => !t.punct)
    .map((t) => t.base);
const GROUPS = [...SHORTHAND, ...SYNONYMS].map((group) => group.map(plain));

/** The name with one synonym swapped for each of its group's other names (#85, rule 7a). */
function synonymsOf(words: string[]): string[][] {
  const out: string[][] = [];
  for (const group of GROUPS) {
    for (const member of group) {
      for (let i = 0; i + member.length <= words.length; i++) {
        if (!member.every((w, k) => words[i + k] === w)) continue;
        for (const other of group) {
          if (other !== member)
            out.push([...words.slice(0, i), ...other, ...words.slice(i + member.length)]);
        }
      }
    }
  }
  return out;
}

function prepare(
  ingredients: MatchIngredient[],
  catalog: MatchCatalogRow[],
): { prepared: Prepared[] } {
  const index = buildAliasIndex(catalog);
  const byCanonical = new Map(catalog.map((c) => [c.canonical_name, c]));
  const prepared = ingredients.map((row): Prepared => {
    const card = cardName(row);
    const catalogRow = byCanonical.get(normalizeName(row.name, index));
    const texts = [
      row.name,
      card,
      ...(catalogRow ? [catalogRow.canonical_name, ...catalogRow.aliases] : []),
    ];
    const seen = new Set<string>();
    const phrases: Phrase[] = [];
    const add = (words: string[], variant: boolean) => {
      const key = words.join(' ');
      if (!key || seen.has(key)) return;
      seen.add(key);
      phrases.push({ words, variant });
    };
    // The names as written first, so a synonym never shadows one.
    const written = texts.map(nameWords);
    for (const words of written) add(words, false);
    for (const words of written) for (const alt of synonymsOf(words)) add(alt, true);
    return {
      card,
      group: coreOf(nameWords(row.name)).join(' '),
      phrases,
      category: catalogRow?.category ?? null,
    };
  });
  return { prepared };
}

// ------------------------------------------------------------- uses vs points

const wordsOnly = (t: Tok | undefined) => (t && !t.punct ? t.w : '');

function isVerbAt(toks: Tok[], i: number, sentStart: number): boolean {
  const t = toks[i]!;
  if (t.punct) return false;
  const prev = i > sentStart ? toks[i - 1] : undefined;
  const afterComma = !prev || prev.punct;
  if (t.w.endsWith('ed') && !VERBS.has(t.w)) return false;
  if (t.w.endsWith('ing') && t.w.length > 4 && !VERBS.has(t.w)) {
    const stem = t.w.slice(0, -3);
    const bases = [stem, `${stem}e`, stem.replace(/(.)\1$/, '$1')];
    if (!bases.some((b) => VERBS.has(b))) return false;
    return afterComma || ['by', 'and', 'or', 'then'].includes(prev!.w);
  }
  if (!VERBS.has(t.w)) return false;
  if (!NOUN_VERBS.has(t.w)) return true;
  if (afterComma) return true;
  const before = prev!.w;
  if (['and', 'or', 'then', 'by', 'to'].includes(before)) return true;
  if (before.endsWith('ly')) return true;
  return CUT_VERBS.has(t.w) && CUT_SIZES.has(before);
}

function isAmount(t: Tok | undefined): boolean {
  if (!t || t.punct) return false;
  return /^[\d¼-¾⅐-⅞]/.test(t.w) || PART_WORDS.has(t.base) || PART_WORDS.has(t.w);
}

/**
 * Does the sentence USE the ingredient whose name starts at token `s`, or only
 * point at it? ("Add the garlic" uses; "to the bowl with the onions" points.)
 */
function usesIngredient(toks: Tok[], s: number, sentStart: number, depth: number[]): boolean {
  // Rule 4: a name inside brackets only points.
  if (depth[s]! > 0) return false;
  // Rule 1: after once/when/while/..., everything up to the first comma only points.
  const first = toks.slice(sentStart).find((t) => !t.punct);
  if (first && OPENERS.has(first.w)) {
    let comma = toks.findIndex((t, i) => i >= sentStart && t.w === ',' && depth[i] === 0);
    if (comma === -1) comma = Infinity;
    if (s < comma) return false;
  }
  // Rule 2: scan back to the nearest verb; the pointer nearest the name counts.
  let pointer = -1;
  let verb = -1;
  let ignorePointers = false;
  for (let i = s - 1; i >= sentStart; i--) {
    const t = toks[i]!;
    if (t.w === ')') {
      // Rule 4: bracketed asides are skipped.
      let d = 1;
      while (--i >= sentStart && d > 0) {
        if (toks[i]!.w === ')') d++;
        else if (toks[i]!.w === '(') d--;
      }
      i++;
      continue;
    }
    if (t.w === 'with' && ['along', 'together'].includes(wordsOnly(toks[i - 1]))) {
      // "along with" reads as "and": a new thing the verb acts on.
      ignorePointers = true;
      i--;
      continue;
    }
    if (isVerbAt(toks, i, sentStart)) {
      verb = i;
      break;
    }
    if (pointer === -1 && !ignorePointers && POINTERS.has(t.w)) pointer = i;
  }
  // Rule 7: no pointer, used.
  if (pointer === -1) return true;
  const word = toks[pointer]!.w;
  // Rule 3 exceptions.
  if (PARTICLES.has(word) && verb !== -1 && verb + 1 === pointer) return true;
  if (word === 'with' && verb !== -1 && WITH_VERBS.has(toks[verb]!.w)) return true;
  if (word === 'of' && isAmount(toks[pointer - 1])) return true;
  return false;
}

const ABBREVIATIONS = new Set('tsp tbsp tbs oz lb lbs pkg approx min hr sec qt pt gal'.split(' '));

const REMAINING =
  /\b(?:remaining ingredients?|rest of the ingredients?|all (?:of )?the (?:other |remaining )?ingredients?|everything else)\b/i;

// ---------------------------------------------------------------- the matcher

interface Hit {
  ing: number;
  use: boolean;
}

/**
 * Which ingredients each step uses. Steps and ingredients are in the order
 * stored; `catalog` is the household's ingredient catalog (aliases and
 * categories), and may be empty.
 */
export function matchStepIngredients(
  steps: { text: string }[],
  ingredients: MatchIngredient[],
  catalog: MatchCatalogRow[] = [],
): StepMatches {
  if (!steps.length) return { steps: [], alsoNeeded: [] };
  const { prepared } = prepare(ingredients, catalog);

  // Every run of words from a name that may stand for the ingredient.
  const runs = new Map<string, RunInfo[]>();
  const wholeKeys: string[][] = prepared.map(() => []);
  let longest = 1;
  prepared.forEach((p, ing) => {
    const put = (key: string, info: RunInfo) => {
      const list = runs.get(key) ?? [];
      const same = list.find(
        (r) => r.ing === ing && r.whole === info.whole && r.main === info.main,
      );
      if (same) same.exact ||= info.exact;
      else list.push(info);
      runs.set(key, list);
    };
    for (const { words, variant } of p.phrases) {
      const core = coreOf(words);
      for (let i = 0; i < words.length; i++) {
        for (let j = i + 1; j <= words.length; j++) {
          const slice = words.slice(i, j);
          if (FILLER.has(slice[0]!) || FILLER.has(slice[slice.length - 1]!)) continue;
          if (slice.length === 1 && cannotStandAlone(slice[0]!, words)) continue;
          const key = slice.join(' ');
          const whole = j - i === words.length || key === core.join(' ');
          const main =
            slice[slice.length - 1] === words[words.length - 1] ||
            slice[slice.length - 1] === core[core.length - 1];
          longest = Math.max(longest, slice.length);
          put(key, { ing, whole, main, exact: !variant });
          if (whole || slice.length > 1) wholeKeys[ing]!.push(key);
        }
      }
      const coreKey = core.join(' ');
      if (!(core.length === 1 && cannotStandAlone(core[0]!, words))) {
        put(coreKey, { ing, whole: true, main: true, exact: !variant });
        wholeKeys[ing]!.push(coreKey);
        longest = Math.max(longest, core.length);
      }
    }
  });

  const stepToks = steps.map((s) => tokenize(s.text));
  const sentenceStart = stepToks.map((toks) => {
    const starts: number[] = [];
    let start = 0;
    toks.forEach((t, i) => {
      starts[i] = start;
      // A period after a unit abbreviation ("1 Tbsp. oil") does not end the sentence.
      const abbreviation = t.w === '.' && ABBREVIATIONS.has(toks[i - 1]?.w ?? '');
      if (['.', ';', '!', '?', ':'].includes(t.w) && !abbreviation) start = i + 1;
    });
    return starts;
  });
  const bracketDepth = stepToks.map((toks) => {
    let d = 0;
    return toks.map((t) => {
      if (t.w === '(') return d++ + 1;
      if (t.w === ')') return d > 0 ? d-- : 0;
      return d;
    });
  });

  // Where each ingredient is named outright (its whole name, or two or more of
  // its words), for rule 6.
  const namedIn: Set<number>[] = prepared.map(() => new Set());
  stepToks.forEach((toks, s) => {
    const joined = toks.map((t) => (t.punct ? '|' : t.base));
    const text = ` ${joined.join(' ')} `;
    wholeKeys.forEach((keys, ing) => {
      if (keys.some((k) => text.includes(` ${k} `))) namedIn[ing]!.add(s);
    });
  });

  const hits: Hit[][] = steps.map(() => []);
  const triggers: { step: number }[] = [];

  stepToks.forEach((toks, s) => {
    const consumed = toks.map(() => false);
    for (let len = longest; len >= 1; len--) {
      for (let pos = 0; pos + len <= toks.length; pos++) {
        const span = toks.slice(pos, pos + len);
        if (span.some((t, k) => t.punct || consumed[pos + k])) continue;
        const key = span.map((t) => t.base).join(' ');
        const cands = runs.get(key);
        if (!cands) continue;
        const winners = resolve(key, cands, s);
        for (let k = 0; k < len; k++) consumed[pos + k] = true;
        if (!winners.length) continue;
        const use = usesIngredient(toks, pos, sentenceStart[s]![pos]!, bracketDepth[s]!);
        for (const ing of winners) hits[s]!.push({ ing, use });
      }
    }
    // Rule 7: "spices" and "seasonings" that no ingredient's name already used up.
    toks.forEach((t, pos) => {
      if (!consumed[pos] && (t.base === 'spice' || t.base === 'seasoning')) {
        if (usesIngredient(toks, pos, sentenceStart[s]![pos]!, bracketDepth[s]!))
          triggers.push({ step: s });
      }
    });
  });

  /** Rule 6: several ingredients share this run of words. */
  function resolve(key: string, all: RunInfo[], step: number): number[] {
    // #85: a name as written beats a synonym of another ingredient's name.
    const cands = all.some((c) => c.exact) ? all.filter((c) => c.exact) : all;
    const ings = [...new Set(cands.map((c) => c.ing))];
    const groups = new Set(ings.map((i) => prepared[i]!.group));
    if (groups.size === 1) return ings;
    const pick = (keep: number[]) => {
      const g = new Set(keep.map((i) => prepared[i]!.group));
      return g.size === 1 ? keep : null;
    };
    const whole = pick([...new Set(cands.filter((c) => c.whole).map((c) => c.ing))]);
    if (whole) return whole;
    if (key === 'pepper') {
      const black = pick(ings.filter((i) => prepared[i]!.group === 'black pepper'));
      if (black) return black;
    }
    const free = ings.filter((i) => {
      const mine = cands.filter((c) => c.ing === i);
      const elsewhere = [...namedIn[i]!].some((s) => s !== step);
      return mine.some((c) => c.main) && !elsewhere;
    });
    return pick(free) ?? [];
  }

  // Which ingredients any step names at all (rule 7 skips these).
  const named = new Set(hits.flatMap((h) => h.map((x) => x.ing)));
  const spiceIngredients = prepared
    .map((p, i) => (p.category === 'Spices' && !named.has(i) ? i : -1))
    .filter((i) => i !== -1);

  // Step by step: what each step uses, and what it only mentions.
  const used = new Set<number>();
  const perStep: Map<number, boolean>[] = [];
  steps.forEach((step, s) => {
    const here = new Map<number, boolean>();
    // Rule 8: used and pointed at in one step counts as used.
    const note = (ing: number, use: boolean) => here.set(ing, use || !!here.get(ing));
    for (const h of hits[s]!) note(h.ing, h.use);
    if (triggers.some((x) => x.step === s)) for (const ing of spiceIngredients) note(ing, true);
    // Decision 4: "the remaining ingredients" uses everything not used yet.
    if (REMAINING.test(step.text)) {
      prepared.forEach((_, ing) => {
        if (!used.has(ing)) note(ing, true);
      });
    }
    for (const [ing, use] of here) if (use) used.add(ing);
    perStep.push(here);
  });

  const firstUse = new Map<number, number>();
  const firstMention = new Map<number, number>();
  perStep.forEach((here, s) => {
    for (const [ing, use] of here) {
      const target = use ? firstUse : firstMention;
      if (!target.has(ing)) target.set(ing, s);
    }
  });
  const showAt = (ing: number) => firstUse.get(ing) ?? firstMention.get(ing);

  // In the order of the ingredient card, as Mealime lists them.
  const out = perStep.map((here, s) =>
    [...here.entries()]
      .filter(([ing, use]) => use || (!firstUse.has(ing) && firstMention.get(ing) === s))
      .sort((a, b) => a[0] - b[0])
      .map(([ing, use]): StepIngredient => ({
        index: ing,
        label: prepared[ing]!.card,
        role: use ? 'use' : 'mention',
        showAmount: showAt(ing) === s,
      })),
  );
  const alsoNeeded = prepared
    .map((p, index) => ({ index, label: p.card }))
    .filter(({ index }) => showAt(index) === undefined);
  return { steps: out, alsoNeeded };
}
