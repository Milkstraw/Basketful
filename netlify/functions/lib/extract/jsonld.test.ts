// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { extractJsonLd, parseInstructions, parseLenient } from './jsonld';
import { cleanText, durationMinutes, parseYield, pickImage } from './values';

const PAGE = 'https://www.example.com/recipes/tacos/';

function page(...blocks: string[]) {
  return `<!doctype html><html><head><title>Page</title>${blocks
    .map((b) => `<script type="application/ld+json">${b}</script>`)
    .join('')}</head><body><h1>Tacos</h1></body></html>`;
}
const json = (value: unknown) => JSON.stringify(value);

// Spec section 10, netlify/functions/lib/extract, the JSON-LD cases.
describe('spec section 10', () => {
  test('JSON-LD in @graph', () => {
    const [recipe] = extractJsonLd(
      page(
        json({
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'WebSite', name: 'Example' },
            { '@type': 'Article', headline: 'Tacos' },
            { '@type': 'Recipe', name: 'Fish Tacos', recipeIngredient: ['1 lb cod'] },
          ],
        }),
      ),
      PAGE,
    );
    expect(recipe).toMatchObject({
      confidence: 'high',
      source: 'jsonld',
      title: 'Fish Tacos',
      ingredients: ['1 lb cod'],
    });
  });

  test('@type as an array ["Recipe", "NewsArticle"]', () => {
    const recipes = extractJsonLd(
      page(
        json({ '@type': ['Recipe', 'NewsArticle'], name: 'Chili', recipeIngredient: ['1 onion'] }),
      ),
      PAGE,
    );
    expect(recipes.map((r) => r.title)).toEqual(['Chili']);
  });

  test('HowToSection instructions become sections', () => {
    const [recipe] = extractJsonLd(
      page(
        json({
          '@type': 'Recipe',
          name: 'Cake',
          recipeInstructions: [
            {
              '@type': 'HowToSection',
              name: 'For the cake:',
              itemListElement: [
                { '@type': 'HowToStep', text: 'Mix.' },
                { '@type': 'HowToStep', text: 'Bake.' },
              ],
            },
            {
              '@type': 'HowToSection',
              name: 'Frosting',
              itemListElement: [{ '@type': 'HowToStep', name: 'Whip', text: 'Whip the cream.' }],
            },
          ],
        }),
      ),
      PAGE,
    );
    expect(recipe?.instructions).toEqual([
      { section: 'For the cake', text: 'Mix.' },
      { section: 'For the cake', text: 'Bake.' },
      { section: 'Frosting', text: 'Whip the cream.' },
    ]);
  });

  test('recipeYield ["4", "4 servings"]', () => {
    const [recipe] = extractJsonLd(
      page(json({ '@type': 'Recipe', name: 'Soup', recipeYield: ['4', '4 servings'] })),
      PAGE,
    );
    expect(recipe).toMatchObject({ servings: 4, yieldText: '4 servings' });
  });

  test('an ingredient line that is a header is kept for the parser to classify', () => {
    const [recipe] = extractJsonLd(
      page(
        json({
          '@type': 'Recipe',
          name: 'Bowl',
          recipeIngredient: ['1 cup rice', 'For the sauce:', '2 tbsp soy sauce'],
        }),
      ),
      PAGE,
    );
    expect(recipe?.ingredients).toEqual(['1 cup rice', 'For the sauce:', '2 tbsp soy sauce']);
  });

  test('image as string, ImageObject, or array picks the right URL, resolving relative URLs', () => {
    expect(pickImage('https://cdn.example.com/a.jpg', PAGE)).toBe('https://cdn.example.com/a.jpg');
    expect(pickImage({ '@type': 'ImageObject', url: '/img/b.jpg' }, PAGE)).toBe(
      'https://www.example.com/img/b.jpg',
    );
    expect(pickImage({ contentUrl: 'c.jpg' }, PAGE)).toBe(
      'https://www.example.com/recipes/tacos/c.jpg',
    );
    expect(
      pickImage(
        [
          { url: 'https://cdn.example.com/small.jpg', width: 300, height: 200 },
          { url: 'https://cdn.example.com/large.jpg', width: 1200, height: 800 },
        ],
        PAGE,
      ),
    ).toBe('https://cdn.example.com/large.jpg');
    expect(
      pickImage(['https://cdn.example.com/first.jpg', 'https://cdn.example.com/second.jpg'], PAGE),
    ).toBe('https://cdn.example.com/first.jpg');
    expect(
      pickImage(
        [
          'https://cdn.example.com/p.jpg?fit=225%2C225',
          'https://cdn.example.com/p-1200x800.jpg',
          'https://cdn.example.com/p.jpg',
        ],
        PAGE,
      ),
    ).toBe('https://cdn.example.com/p.jpg');
    expect(
      pickImage(
        ['https://cdn.example.com/p-300x200.jpg', 'https://cdn.example.com/p-1200x800.jpg'],
        PAGE,
      ),
    ).toBe('https://cdn.example.com/p-1200x800.jpg');
    expect(
      pickImage(
        [
          'https://cdn.example.com/upload/w_300,h_200/p.jpg',
          'https://cdn.example.com/upload/w_1600,h_900/p.jpg',
        ],
        PAGE,
      ),
    ).toBe('https://cdn.example.com/upload/w_1600,h_900/p.jpg');
    expect(pickImage(undefined, PAGE)).toBeNull();
    expect(pickImage('javascript:alert(1)', PAGE)).toBeNull();
  });
});

describe('blocks in the wild', () => {
  test('several blocks: a broken one is skipped, the good one is read', () => {
    const recipes = extractJsonLd(
      page(
        '{ this is not json',
        json({ '@type': 'Recipe', name: 'Good', recipeIngredient: ['1 egg'] }),
      ),
      PAGE,
    );
    expect(recipes.map((r) => r.title)).toEqual(['Good']);
  });

  test('trailing commas, HTML comments, and raw newlines inside strings are repaired', () => {
    const broken = `<!--
    {"@type": "Recipe", "name": "Messy
Pie", "recipeIngredient": ["1 crust", "2 apples",],}
    -->`;
    expect(parseLenient(broken)).toMatchObject({ name: 'Messy Pie' });
    expect(extractJsonLd(page(broken), PAGE)[0]?.ingredients).toEqual(['1 crust', '2 apples']);
  });

  test('a Recipe under mainEntity is found', () => {
    const [recipe] = extractJsonLd(
      page(json({ '@type': 'WebPage', mainEntity: { '@type': 'Recipe', name: 'Nested' } })),
      PAGE,
    );
    expect(recipe?.title).toBe('Nested');
  });

  test('a roundup page returns every recipe in order', () => {
    const recipes = extractJsonLd(
      page(
        json([
          { '@type': 'Recipe', name: 'One', recipeIngredient: ['a'] },
          { '@type': 'Recipe', name: 'Two', recipeIngredient: ['b'] },
        ]),
      ),
      PAGE,
    );
    expect(recipes.map((r) => r.title)).toEqual(['One', 'Two']);
  });

  test('type attribute with a charset and a schema.org URL @type still match', () => {
    const html = `<script type="application/ld+json; charset=utf-8">${json({
      '@type': 'http://schema.org/Recipe',
      name: 'Typed',
    })}</script>`;
    expect(extractJsonLd(html, PAGE)[0]?.title).toBe('Typed');
  });

  test('HTML entities and <br> inside strings', () => {
    const [recipe] = extractJsonLd(
      page(
        json({
          '@type': 'Recipe',
          name: 'Mac &amp; Cheese',
          recipeIngredient: ['1 cup <b>shredded</b> cheddar', '2 tbsp butter<br>1 tsp salt'],
          recipeInstructions: 'Boil the pasta.<br/>Stir in the cheese &amp; butter.',
        }),
      ),
      PAGE,
    );
    expect(recipe).toMatchObject({
      title: 'Mac & Cheese',
      ingredients: ['1 cup shredded cheddar', '2 tbsp butter', '1 tsp salt'],
      instructions: [{ text: 'Boil the pasta.' }, { text: 'Stir in the cheese & butter.' }],
    });
  });

  test('the full field set, with the node kept as the import snapshot', () => {
    const node = {
      '@type': 'Recipe',
      name: 'Pad Thai',
      description: 'Weeknight noodles.',
      prepTime: 'PT15M',
      cookTime: 'PT10M',
      totalTime: 'PT25M',
      recipeYield: 4,
      keywords: 'noodles, thai, quick',
      recipeCuisine: ['Thai'],
      recipeCategory: 'Dinner',
      suitableForDiet: 'https://schema.org/GlutenFreeDiet',
      image: 'https://cdn.example.com/pad-thai.jpg',
    };
    const [recipe] = extractJsonLd(page(json(node)), PAGE);
    expect(recipe).toEqual({
      confidence: 'high',
      source: 'jsonld',
      title: 'Pad Thai',
      description: 'Weeknight noodles.',
      ingredients: [],
      instructions: [],
      servings: 4,
      yieldText: null,
      prepMinutes: 15,
      cookMinutes: 10,
      totalMinutes: 25,
      image: 'https://cdn.example.com/pad-thai.jpg',
      keywords: ['noodles', 'thai', 'quick'],
      recipeCuisine: ['Thai'],
      recipeCategory: ['Dinner'],
      suitableForDiet: ['https://schema.org/GlutenFreeDiet'],
      notes: null,
      snapshot: node,
    });
  });

  test('a page with no JSON-LD recipe returns nothing', () => {
    expect(extractJsonLd(page(json({ '@type': 'WebSite', name: 'Blog' })), PAGE)).toEqual([]);
    expect(extractJsonLd('<html><body>No data</body></html>', PAGE)).toEqual([]);
  });
});

describe('recipeInstructions shapes', () => {
  test('string with newlines and pasted numbering', () => {
    expect(parseInstructions('1. Chop.\n2. Fry.')).toEqual([{ text: 'Chop.' }, { text: 'Fry.' }]);
  });

  test('string array', () => {
    expect(parseInstructions(['Chop.', 'Fry.'])).toEqual([{ text: 'Chop.' }, { text: 'Fry.' }]);
  });

  test('HowToStep list, name used when text is missing', () => {
    expect(
      parseInstructions([
        { '@type': 'HowToStep', text: 'Chop the onion.' },
        { '@type': 'HowToStep', name: 'Fry it.' },
      ]),
    ).toEqual([{ text: 'Chop the onion.' }, { text: 'Fry it.' }]);
  });

  test('ItemList without @type HowToSection still reads its items', () => {
    expect(
      parseInstructions({ '@type': 'ItemList', itemListElement: [{ text: 'A.' }, { text: 'B.' }] }),
    ).toEqual([{ text: 'A.' }, { text: 'B.' }]);
  });
});

describe('values', () => {
  test.each([
    ['PT20M', 20],
    ['PT1H30M', 90],
    ['P0DT0H45M', 45],
    ['PT90M', 90],
    ['P1D', 1440],
    ['PT0S', null],
    ['20 minutes', null],
    ['PT', null],
  ])('duration %s -> %s', (value, minutes) => {
    expect(durationMinutes(value)).toBe(minutes);
  });

  test.each([
    [4, 4, null],
    ['4 servings', 4, '4 servings'],
    ['Makes 12', 12, 'Makes 12'],
    ['4-6', 4, null],
    [['4', '4 servings'], 4, '4 servings'],
    ['Serves a crowd', null, 'Serves a crowd'],
    [undefined, null, null],
  ])('yield %j -> %s / %s', (value, servings, yieldText) => {
    expect(parseYield(value)).toEqual({ servings, yieldText });
  });

  test('cleanText leaves plain text alone and trims', () => {
    expect(cleanText('  2 cups   flour ')).toBe('2 cups flour');
    expect(cleanText(null)).toBe('');
  });
});
