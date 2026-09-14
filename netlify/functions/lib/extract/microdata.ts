// Tier 2 of URL import (spec 4.4): schema.org Recipe in microdata. Pure. Each
// itemscope becomes a node shaped like JSON-LD, so jsonld.ts's normalizers
// read it the same way.
import { load, type CheerioAPI } from 'cheerio/slim';
import type { ExtractedRecipe } from './types';
import { toRecipe, type Node } from './jsonld';
import { blockText } from './values';

type Item = ReturnType<CheerioAPI>;

// The microdata value of an itemprop element (HTML spec, "values").
function propValue($: CheerioAPI, el: Item): unknown {
  if (el.is('[itemscope]')) return toNode($, el);
  if (el.is('meta')) return el.attr('content') ?? '';
  if (el.is('a, area, link')) return el.attr('href') ?? '';
  if (el.is('img, audio, video, source, embed, iframe')) return el.attr('src') ?? '';
  if (el.is('time')) return el.attr('datetime') ?? el.text();
  if (el.is('data, meter')) return el.attr('value') ?? el.text();
  return blockText(el.html() ?? '');
}

function toNode($: CheerioAPI, scope: Item): Node {
  const node: Node = {};
  const types = (scope.attr('itemtype') ?? '').split(/\s+/).filter(Boolean);
  if (types.length) node['@type'] = types.length === 1 ? types[0] : types;
  scope.find('[itemprop]').each((_, found) => {
    const el = $(found);
    // A property belongs to the nearest enclosing item, not to items further out.
    if (el.parent().closest('[itemscope]').get(0) !== scope.get(0)) return;
    const value = propValue($, el);
    for (const name of (el.attr('itemprop') ?? '').split(/\s+/).filter(Boolean)) {
      const prev = node[name];
      node[name] =
        prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
    }
  });
  return node;
}

/** Every schema.org Recipe item in the page's microdata. */
export function extractMicrodata(html: string, pageUrl: string): ExtractedRecipe[] {
  const $ = load(html);
  return $('[itemscope][itemtype]')
    .filter((_, el) =>
      ($(el).attr('itemtype') ?? '').split(/\s+/).some((t) => /(^|[/:])Recipe$/.test(t)),
    )
    .toArray()
    .map((el) => {
      const scope = $(el);
      const node = toNode($, scope);
      // Jetpack and other h-recipe markup put the method in a microformat
      // container with no itemprop.
      if (node.recipeInstructions === undefined) {
        const method = scope.find('.e-instructions, .instructions').first();
        if (method.length) node.recipeInstructions = blockText(method.html() ?? '');
      }
      return toRecipe(node, pageUrl, 'microdata');
    })
    .filter((r) => r.title || r.ingredients.length);
}
