// Automatic tagging (spec 4.2). Pure: vocabulary rows and recipe data in, tag
// ids out. reconcileTags applies the "never re-add a removed tag, never drop a
// user tag" rules against a recipe's existing recipe_tags rows.
import {
  DAIRY,
  EGG_OR_HONEY,
  GLUTEN,
  NOT_VEGETARIAN,
  NUTS,
  PROTEIN,
  SCHEMA_DIETS,
  STOCK_WORDS,
  type Dictionary,
} from './dictionaries';

export interface TagDef {
  id: string;
  family: 'cuisine' | 'dish_type' | 'protein' | 'diet' | 'other';
  slug: string;
  label: string;
  synonyms: string[];
}

export interface TagInput {
  title: string;
  /** Normalized ingredient names of the original version. */
  ingredientNames: string[];
  /** schema.org fields from an import, as received. */
  keywords?: string[];
  recipeCuisine?: string[];
  recipeCategory?: string[];
  suitableForDiet?: string[];
}

export interface ExistingTag {
  tag_id: string;
  source: 'auto' | 'user';
  is_suppressed: boolean;
}

function fold(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function escape(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Whole-word, case-insensitive, and tolerant of a plural "s" / "es".
const patterns = new Map<string, RegExp>();
function hasWord(text: string, term: string): boolean {
  let re = patterns.get(term);
  if (!re) {
    re = new RegExp(`(?<![\\p{L}\\p{N}])${escape(fold(term))}(?:e?s)?(?![\\p{L}\\p{N}])`, 'u');
    patterns.set(term, re);
  }
  return re.test(text);
}

function matches(name: string, dict: Dictionary): boolean {
  let text = fold(name);
  for (const phrase of dict.exclude ?? []) {
    if (hasWord(text, phrase)) text = text.replace(new RegExp(escape(fold(phrase)), 'g'), ' ');
  }
  return dict.terms.some((term) => hasWord(text, term));
}

/** Tag ids detected for a recipe, in vocabulary order. Values with no tag are dropped. */
export function detectTags(input: TagInput, vocabulary: TagDef[]): string[] {
  const slugs = new Set<string>();
  const hits = new Map<string, string[]>();
  const title = fold(input.title);
  const keywords = (input.keywords ?? []).map(fold);

  // 1. Structured data: each value matched exactly against a label or synonym.
  const structured = [...(input.recipeCuisine ?? []), ...(input.recipeCategory ?? []), ...keywords];
  for (const value of structured.map(fold)) {
    for (const tag of vocabulary) {
      if ([tag.label, ...tag.synonyms].some((s) => fold(s) === value)) slugs.add(tag.slug);
    }
  }
  for (const diet of input.suitableForDiet ?? []) {
    const slug = SCHEMA_DIETS[diet.replace(/^https?:\/\/schema\.org\//, '')];
    if (slug) slugs.add(slug);
  }

  // 2. Title and keywords: cuisine and dish-type synonyms as whole words.
  const searchable = [title, ...keywords];
  for (const tag of vocabulary) {
    if (tag.family !== 'cuisine' && tag.family !== 'dish_type') continue;
    const found = tag.synonyms.filter((s) => searchable.some((text) => hasWord(text, s)));
    if (found.length) {
      slugs.add(tag.slug);
      hits.set(tag.slug, found);
    }
  }
  // Spec 4.2: "curry" is Indian only when no Thai term also hits.
  if (slugs.has('thai') && hits.get('indian')?.every((s) => s === 'curry')) slugs.delete('indian');

  // 3. Proteins: from the title and from ingredient names (stock and broth excluded).
  const proteinSources = [
    title,
    ...input.ingredientNames.filter((n) => !STOCK_WORDS.test(fold(n))),
  ];
  for (const [slug, dict] of Object.entries(PROTEIN)) {
    if (proteinSources.some((text) => matches(text, dict))) slugs.add(slug);
  }

  // Absence-derived tags need ingredients to be absent from.
  const names = input.ingredientNames;
  if (names.length) {
    const anyHit = (dict: Dictionary) => names.some((n) => matches(n, dict));
    const meat =
      Object.values(PROTEIN).some((dict) => names.some((n) => matches(n, dict))) ||
      anyHit(NOT_VEGETARIAN) ||
      Object.keys(PROTEIN).some((slug) => slugs.has(slug));
    const dairyFree = !anyHit(DAIRY);
    if (!meat) {
      slugs.add('vegetarian');
      slugs.add('vegetarian-diet');
    }
    if (dairyFree) slugs.add('dairy-free');
    if (!anyHit(GLUTEN)) slugs.add('gluten-free');
    if (!anyHit(NUTS)) slugs.add('nut-free');
    if (!meat && dairyFree && !anyHit(EGG_OR_HONEY)) slugs.add('vegan');
  }

  return vocabulary.filter((tag) => slugs.has(tag.slug)).map((tag) => tag.id);
}

/**
 * What re-detection changes: insert detected tags the recipe does not have,
 * delete auto tags no longer detected. User tags and suppressed rows are
 * never touched, so a removed tag is never re-added.
 */
export function reconcileTags(existing: ExistingTag[], detected: string[]) {
  const have = new Map(existing.map((row) => [row.tag_id, row]));
  const wanted = new Set(detected);
  return {
    insert: detected.filter((id) => !have.has(id)),
    delete: existing
      .filter((row) => row.source === 'auto' && !row.is_suppressed && !wanted.has(row.tag_id))
      .map((row) => row.tag_id),
  };
}
