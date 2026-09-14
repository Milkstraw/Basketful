// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { parseIngredients } from '@/lib/ingredients/parse';
import { extractRecipes } from './index';
import { extractMicrodata } from './microdata';
import { extractHeuristic } from './heuristic';
import { resolveUrl } from './values';

const PAGE = 'https://www.example.com/recipes/soup/';
const html = (head: string, body: string) =>
  `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

// Spec section 10, netlify/functions/lib/extract: the fallback tiers and images.
describe('spec section 10', () => {
  test('microdata-only page', () => {
    const [recipe] = extractRecipes(
      html(
        '<title>Soup | Example</title>',
        `<article itemscope itemtype="http://schema.org/Recipe">
          <h1 itemprop="name">Lentil Soup</h1>
          <img itemprop="image" src="/img/soup.jpg">
          <meta itemprop="totalTime" content="PT40M">
          <span itemprop="recipeYield">Serves 4</span>
          <ul>
            <li itemprop="recipeIngredient">1 cup lentils</li>
            <li itemprop="recipeIngredient">4 cups stock</li>
          </ul>
          <ol itemprop="recipeInstructions">
            <li>Rinse the lentils.</li>
            <li>Simmer 30 minutes.</li>
          </ol>
          <div itemprop="author" itemscope itemtype="http://schema.org/Person">
            <span itemprop="name">Not the recipe name</span>
          </div>
        </article>`,
      ),
      PAGE,
    );
    expect(recipe).toMatchObject({
      confidence: 'high',
      source: 'microdata',
      title: 'Lentil Soup',
      ingredients: ['1 cup lentils', '4 cups stock'],
      instructions: [{ text: 'Rinse the lentils.' }, { text: 'Simmer 30 minutes.' }],
      servings: 4,
      totalMinutes: 40,
      image: 'https://www.example.com/img/soup.jpg',
    });
  });

  test('microdata HowToStep items and multiple itemtypes', () => {
    const [recipe] = extractMicrodata(
      html(
        '',
        `<div itemscope itemtype="https://schema.org/Recipe https://schema.org/Thing">
          <span itemprop="name">Toast</span>
          <div itemprop="recipeInstructions" itemscope itemtype="https://schema.org/HowToStep">
            <p itemprop="text">Toast the bread.</p>
          </div>
          <div itemprop="recipeInstructions" itemscope itemtype="https://schema.org/HowToStep">
            <p itemprop="text">Butter it.</p>
          </div>
        </div>`,
      ),
      PAGE,
    );
    expect(recipe?.instructions).toEqual([{ text: 'Toast the bread.' }, { text: 'Butter it.' }]);
  });

  test('heuristic page returns confidence low', () => {
    const [recipe] = extractRecipes(
      html(
        '<meta property="og:title" content="Grandma&#39;s Chili">',
        `<h1>Grandma's Chili</h1><p>A story first.</p>
        <div class="card">
          <div class="head"><h2>Ingredients</h2></div>
          <ul><li>1 lb ground beef</li><li>1 onion</li></ul>
          <h3>For the topping</h3>
          <ul><li>1 cup cheddar</li></ul>
          <h2>Directions</h2>
          <ol><li>Brown the beef.</li><li>Add everything else.</li></ol>
        </div>
        <h2>Comments</h2><ul><li>Loved it</li></ul>`,
      ),
      PAGE,
    );
    expect(recipe).toMatchObject({
      confidence: 'low',
      source: 'heuristic',
      title: "Grandma's Chili",
      ingredients: ['1 lb ground beef', '1 onion', 'For the topping:', '1 cup cheddar'],
      instructions: [{ text: 'Brown the beef.' }, { text: 'Add everything else.' }],
    });
    expect(parseIngredients(recipe!.ingredients).map((r) => r.section)).toEqual([
      null,
      null,
      'For the topping',
    ]);
  });

  test('heuristic needs an ingredients list', () => {
    expect(extractHeuristic(html('', '<h2>Ingredients</h2><p>Some prose.</p>'))).toBeNull();
  });

  test('page with nothing returns confidence none and the title', () => {
    expect(
      extractRecipes(html('<title>About us</title>', '<p>Nothing to cook.</p>'), PAGE),
    ).toEqual([
      expect.objectContaining({
        confidence: 'none',
        source: 'none',
        title: 'About us',
        image: null,
      }),
    ]);
  });

  test('page with no recipe image falls back to og:image', () => {
    const [recipe] = extractRecipes(
      html(
        `<meta property="og:image" content="https://cdn.example.com/og.jpg">
         <meta name="twitter:image" content="https://cdn.example.com/tw.jpg">
         <script type="application/ld+json">{"@type":"Recipe","name":"Soup","recipeIngredient":["1 cup stock"]}</script>`,
        '',
      ),
      PAGE,
    );
    expect(recipe?.image).toBe('https://cdn.example.com/og.jpg');
  });

  test('then twitter:image, then image_src; relative URLs resolve against the page', () => {
    const twitter = extractRecipes(
      html('<title>x</title><meta name="twitter:image" content="tw.jpg">', ''),
      PAGE,
    );
    expect(twitter[0]?.image).toBe('https://www.example.com/recipes/soup/tw.jpg');
    const link = extractRecipes(html('<link rel="image_src" href="/src.jpg">', ''), PAGE);
    expect(link[0]?.image).toBe('https://www.example.com/src.jpg');
  });

  test('page with neither returns image null', () => {
    const [recipe] = extractRecipes(
      html('<script type="application/ld+json">{"@type":"Recipe","name":"Soup"}</script>', ''),
      PAGE,
    );
    expect(recipe).toMatchObject({ title: 'Soup', image: null });
  });

  test('a recipe image beats og:image', () => {
    const [recipe] = extractRecipes(
      html(
        `<meta property="og:image" content="https://cdn.example.com/og.jpg">
         <script type="application/ld+json">{"@type":"Recipe","name":"Soup","image":"/hero.jpg"}</script>`,
        '',
      ),
      PAGE,
    );
    expect(recipe?.image).toBe('https://www.example.com/hero.jpg');
  });
});

test('resolveUrl leaves an already-decoded query alone but decodes real entities', () => {
  expect(resolveUrl('https://x.com/a.jpg?w=1&notes=2', PAGE)).toBe(
    'https://x.com/a.jpg?w=1&notes=2',
  );
  expect(resolveUrl('https://x.com/a.jpg?w=1&#038;h=2', PAGE)).toBe('https://x.com/a.jpg?w=1&h=2');
});
