// Tier 1 of URL import (spec 4.4): schema.org Recipe in JSON-LD. Pure: HTML
// and the page URL in, every Recipe node found out (a roundup page has several;
// the caller takes the first and offers the rest).
import { load } from 'cheerio/slim';
import type { ExtractedRecipe, Step } from './types';
import { cleanText, durationMinutes, parseYield, pickImage, toList } from './values';

export type Node = Record<string, unknown>;

/**
 * JSON.parse, then one repair pass for what sites get wrong: HTML comments and
 * CDATA wrappers, trailing commas, and raw newlines or tabs inside strings.
 */
export function parseLenient(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const repaired = text
      .replace(/<!--|-->/g, '')
      .replace(/^\s*\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>\s*$/g, '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(repaired);
    } catch {
      return undefined;
    }
  }
}

function isRecipe(node: Node): boolean {
  const type = node['@type'];
  const types = Array.isArray(type) ? type : [type];
  return types.some((t) => typeof t === 'string' && /(^|[/:])Recipe$/.test(t));
}

/** Every Recipe node in a parsed block: top level, arrays, @graph, mainEntity, anywhere. */
function collectRecipes(value: unknown, out: Node[]) {
  if (Array.isArray(value)) {
    for (const item of value) collectRecipes(item, out);
    return;
  }
  if (!value || typeof value !== 'object') return;
  const node = value as Node;
  if (isRecipe(node)) {
    out.push(node);
    return;
  }
  for (const child of Object.values(node)) collectRecipes(child, out);
}

function typeOf(node: Node): string[] {
  const type = node['@type'];
  return (Array.isArray(type) ? type : [type]).filter((t): t is string => typeof t === 'string');
}

/**
 * recipeInstructions as a string, string[], HowToStep[], HowToSection[] (each
 * with itemListElement), ItemList, or nestings of those.
 */
export function parseInstructions(value: unknown, section?: string): Step[] {
  if (value == null) return [];
  if (typeof value === 'string' || typeof value === 'number') {
    return cleanText(value)
      .split('\n')
      .map((line) => line.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s*/i, '').trim())
      .filter(Boolean)
      .map((text) => (section ? { section, text } : { text }));
  }
  if (Array.isArray(value)) return value.flatMap((item) => parseInstructions(item, section));
  if (typeof value !== 'object') return [];

  const node = value as Node;
  const types = typeOf(node);
  if (types.includes('HowToSection') || (node.itemListElement && !node.text)) {
    const name = cleanText(node.name).replace(/:$/, '') || section;
    return parseInstructions(node.itemListElement, name);
  }
  // HowToStep, HowToDirection, HowToTip: text wins over name, which is often a truncated copy.
  return parseInstructions(node.text ?? node.name ?? node.description, section);
}

function ingredientLines(node: Node): string[] {
  const raw = node.recipeIngredient ?? node.ingredients;
  return (
    (Array.isArray(raw) ? raw : raw == null ? [] : [raw])
      .flatMap((line) => cleanText(line).split('\n'))
      // WordPress Recipe Maker wraps notes that are already parenthesized: "water ((or oil))".
      .map((line) => line.replace(/\(\(([^()]*)\)\)/g, '($1)').trim())
      .filter(Boolean)
  );
}

/** A schema.org Recipe node (from JSON-LD, or microdata shaped like it) as an ExtractedRecipe. */
export function toRecipe(
  node: Node,
  pageUrl: string,
  source: 'jsonld' | 'microdata' = 'jsonld',
): ExtractedRecipe {
  const title = cleanText(Array.isArray(node.name) ? node.name[0] : node.name) || null;
  return {
    confidence: 'high',
    source,
    title,
    description: cleanText(node.description) || null,
    ingredients: ingredientLines(node),
    instructions: parseInstructions(node.recipeInstructions),
    ...parseYield(node.recipeYield ?? node.yield),
    prepMinutes: durationMinutes(node.prepTime),
    cookMinutes: durationMinutes(node.cookTime),
    totalMinutes: durationMinutes(node.totalTime),
    image: pickImage(node.image, pageUrl),
    keywords: toList(node.keywords),
    recipeCuisine: toList(node.recipeCuisine),
    recipeCategory: toList(node.recipeCategory),
    suitableForDiet: toList(node.suitableForDiet),
    notes: null,
    snapshot: node,
  };
}

/** Every schema.org Recipe in the page's JSON-LD blocks. Broken blocks are skipped. */
export function extractJsonLd(html: string, pageUrl: string): ExtractedRecipe[] {
  const $ = load(html);
  const nodes: Node[] = [];
  $('script').each((_, el) => {
    const type = ($(el).attr('type') ?? '').toLowerCase();
    if (!type.includes('ld+json')) return;
    const parsed = parseLenient($(el).text());
    if (parsed !== undefined) collectRecipes(parsed, nodes);
  });
  // A recipe with no title and no ingredients is noise (an empty Recipe stub).
  return nodes
    .map((node) => toRecipe(node, pageUrl))
    .filter((r) => r.title || r.ingredients.length);
}
