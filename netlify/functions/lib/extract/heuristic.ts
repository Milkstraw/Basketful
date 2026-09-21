// Tier 3 of URL import (spec 4.4): no structured data, so read the page the way
// a person would. A heading matching /ingredients/i followed by lists, and the
// same for the method. Pure. Always confidence 'low'.
import { load, type CheerioAPI } from 'cheerio/slim';
import type { ExtractedRecipe, Step } from './types';
import { blockText, cleanText } from './values';

const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

interface Group {
  label: string | null;
  lines: string[];
}

/**
 * The list items under the first short heading matching `pattern`, grouped by
 * the deeper subheadings between them ("For the sauce").
 * ponytail: reads until the next heading at the same level or higher, so a page
 * with no heading after the method also picks up any lists below it (comments,
 * related links). Stop at the recipe card's container if that shows up in practice.
 */
function listsUnder($: CheerioAPI, pattern: RegExp): Group[] {
  const heading = $(HEADINGS.join(','))
    .filter((_, el) => {
      const text = cleanText($(el).text());
      return text.length <= 40 && pattern.test(text);
    })
    .first();
  if (!heading.length) return [];
  const level = Number(heading.prop('tagName')?.slice(1) ?? 6);
  const stop = HEADINGS.slice(0, level).join(',');

  // A heading wrapped in its own div has its lists after the wrapper.
  let start = heading;
  for (let i = 0; i < 3 && !start.nextUntil(stop).is('ul, ol, :has(ul, ol)'); i++) {
    start = start.parent();
  }

  const groups: Group[] = [];
  let label: string | null = null;
  start.nextUntil(stop).each((_, el) => {
    const block = $(el);
    if (block.is(HEADINGS.join(','))) {
      label = cleanText(block.text()).replace(/:$/, '') || null;
      return;
    }
    const items = block.is('ul, ol') ? block.children('li') : block.find('ul > li, ol > li');
    const lines = items
      .toArray()
      .map((li) => blockText($(li).html() ?? ''))
      .filter(Boolean);
    if (lines.length) groups.push({ label, lines });
  });
  return groups;
}

/** og:title, then the first h1, then <title>. */
export function pageTitle($: CheerioAPI): string | null {
  return (
    cleanText($('meta[property="og:title"]').attr('content')) ||
    cleanText($('h1').first().text()) ||
    cleanText($('title').first().text()) ||
    null
  );
}

export function extractHeuristic(html: string): ExtractedRecipe | null {
  const $ = load(html);
  const ingredientGroups = listsUnder($, /ingredients/i);
  if (!ingredientGroups.length) return null;
  const methodGroups = listsUnder($, /instructions|directions|method|preparation/i);

  return {
    confidence: 'low',
    source: 'heuristic',
    title: pageTitle($),
    description: cleanText($('meta[name="description"]').attr('content')) || null,
    // Subheadings become header lines, which lib/ingredients/parse.ts turns into sections.
    ingredients: ingredientGroups.flatMap((g) => (g.label ? [`${g.label}:`, ...g.lines] : g.lines)),
    instructions: methodGroups.flatMap((g) =>
      g.lines.map((text): Step => (g.label ? { section: g.label, text } : { text })),
    ),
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
    snapshot: { ingredientGroups, methodGroups },
  };
}
