// URL import extraction (spec 4.4): JSON-LD, then microdata, then the heading
// heuristic, then nothing. Pure: HTML and the page URL in, recipes out. Never
// empty: a page with no recipe returns one confidence 'none' result carrying
// the title, so the client can open the manual form prefilled.
import { load, type CheerioAPI } from 'cheerio/slim';
import { extractHeuristic, pageTitle } from './heuristic';
import { extractJsonLd } from './jsonld';
import { extractMicrodata } from './microdata';
import type { ExtractedRecipe } from './types';
import { resolveUrl } from './values';
import { wprmNotes } from './wprm';

export type { ExtractedRecipe, Step } from './types';

/** Spec 4.4a steps 2 and 3: og:image, twitter:image, then <link rel="image_src">. */
export function pageImage($: CheerioAPI, pageUrl: string): string | null {
  const candidates = [
    $('meta[property="og:image"]').attr('content'),
    $('meta[name="twitter:image"], meta[property="twitter:image"]').attr('content'),
    $('link[rel~="image_src"]').attr('href'),
  ];
  for (const url of candidates) {
    const resolved = url?.trim() ? resolveUrl(url, pageUrl) : null;
    if (resolved) return resolved;
  }
  return null;
}

/** A JSON-LD document as the page script block the extractor reads; a "</" inside cannot end it. */
export function jsonLdAsHtml(json: string): string {
  return `<script type="application/ld+json">${json.replace(/<\//g, '<\\/')}</script>`;
}

/** The 'none' result: no recipe found, only a title for the manual form. */
export function emptyRecipe(title: string | null, snapshot: unknown = null): ExtractedRecipe {
  return {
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
    snapshot,
  };
}

const nothing = ($: CheerioAPI) => emptyRecipe(pageTitle($));

export function extractRecipes(html: string, pageUrl: string): ExtractedRecipe[] {
  const found = extractJsonLd(html, pageUrl);
  if (!found.length) found.push(...extractMicrodata(html, pageUrl));
  if (!found.length) {
    const heuristic = extractHeuristic(html);
    if (heuristic) found.push(heuristic);
  }
  const $ = load(html);
  if (!found.length) found.push(nothing($));
  const fallback = pageImage($, pageUrl);
  // Notes are an enrichment pass, kept even on a 'none' result. One recipe and
  // one card only: with several recipes we cannot tell whose card is whose.
  const notes = found.length === 1 ? wprmNotes($) : null;
  return found.map((r) => ({ ...r, image: r.image ?? fallback, notes: r.notes ?? notes }));
}
