// @vitest-environment node
// The JSON-LD tier against saved pages from real sites (spec section 8, phase 1).
// Sources and fetch notes: __fixtures__/README.md.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseIngredients } from '@/lib/ingredients/parse';
import { extractJsonLd } from './jsonld';

function extract(file: string, url: string) {
  const html = readFileSync(resolve('netlify/functions/lib/extract/__fixtures__', file), 'utf8');
  return extractJsonLd(html, url);
}

describe('real pages with JSON-LD', () => {
  test('allrecipes: Recipe typed as ["Recipe", "NewsArticle"]', () => {
    const [recipe] = extract(
      'allrecipes.html',
      'https://www.allrecipes.com/recipe/16354/easy-meatloaf/',
    );
    expect(recipe).toMatchObject({
      title: 'Easy Meatloaf',
      servings: 8,
      prepMinutes: 15,
      cookMinutes: 60,
      totalMinutes: 75,
      recipeCuisine: ['American'],
    });
    expect((recipe?.snapshot as { '@type': unknown })['@type']).toEqual(['Recipe', 'NewsArticle']);
    expect(recipe?.ingredients).toHaveLength(9);
    expect(recipe?.ingredients[0]).toBe('1.5 pounds ground beef');
    expect(recipe?.instructions).toHaveLength(5);
    expect(recipe?.image).toMatch(/^https:\/\/www\.allrecipes\.com\/thmb\/.+\.jpg$/);
  });

  test('seriouseats', () => {
    const [recipe] = extract('seriouseats.html', 'https://www.seriouseats.com/');
    expect(recipe).toMatchObject({
      title: "The Food Lab's Chocolate Chip Cookies",
      servings: 28,
      prepMinutes: 20,
      cookMinutes: 30,
    });
    expect(recipe?.ingredients).toHaveLength(11);
    expect(recipe?.instructions).toHaveLength(6);
  });

  test('minimalistbaker (WordPress Recipe Maker): doubled note parentheses are collapsed', () => {
    const [recipe] = extract('minimalistbaker-wprm.html', 'https://minimalistbaker.com/');
    expect(recipe).toMatchObject({
      title: '1-Pot Everyday Lentil Soup',
      servings: 4,
      totalMinutes: 40,
    });
    expect(recipe?.ingredients[0]).toBe(
      '2 Tbsp water (or sub oil of choice // such as avocado or coconut)',
    );
    // Genuinely nested parentheses are left alone.
    expect(recipe?.ingredients[1]).toBe(
      '2 cloves garlic (minced (or sub 2 Tbsp garlic-infused oil*))',
    );
    expect(recipe?.recipeCategory).toEqual(['Entrée', 'Side', 'Soup']);
  });

  test('bonappetit: yield as a "Makes 16" string', () => {
    const [recipe] = extract('bonappetit.html', 'https://www.bonappetit.com/');
    expect(recipe).toMatchObject({
      title: 'BA’s Best Chocolate Chip Cookies',
      servings: 16,
      yieldText: 'Makes 16',
    });
    expect(recipe?.ingredients).toHaveLength(10);
  });

  test('simplyrecipes: HowToSection instructions become sections', () => {
    const [recipe] = extract('simplyrecipes.html', 'https://www.simplyrecipes.com/');
    expect(recipe?.title).toBe('Homemade Pizza & Pizza Dough');
    expect([...new Set(recipe?.instructions.map((s) => s.section))]).toEqual([
      'Making the Pizza Dough',
      'Preparing the Pizzas',
    ]);
    expect(recipe?.instructions).toHaveLength(13);
    expect(recipe?.ingredients).toHaveLength(25);
  });

  test('kingarthurbaking: metric and US amounts both present; semicolon keywords split', () => {
    const [recipe] = extract('kingarthurbaking.html', 'https://www.kingarthurbaking.com/');
    expect(recipe).toMatchObject({
      title: 'Classic Sandwich Bread',
      servings: 16,
      yieldText: '1 loaf',
    });
    expect(recipe?.ingredients[0]).toBe('3 cups (360g) King Arthur Unbleached All-Purpose Flour');
    expect(recipe?.keywords).toEqual(['Sandwich bread', 'Tangzhong']);
    // The parser takes the US amount; "(360g)" stays in the name until normalize drops it.
    const [flour] = parseIngredients(recipe!.ingredients);
    expect(flour).toMatchObject({ quantity: 3, unit: 'cup' });
    expect(flour?.name).toContain('Flour');
  });

  test('pinchofyum (Tasty Recipes): the full-size image wins over size-hinted thumbnails', () => {
    const [recipe] = extract('pinchofyum-tasty.html', 'https://pinchofyum.com/');
    expect(recipe).toMatchObject({
      title: 'The Best Soft Chocolate Chip Cookies',
      servings: 12,
      yieldText: '12 cookies',
      image: 'https://pinchofyum.com/tachyon/Chocolate-Chip-Cookies-Recipe.jpg',
    });
    expect(recipe?.ingredients).toHaveLength(9);
  });

  test('nytcooking: marked isAccessibleForFree false, yet the JSON-LD carries the recipe', () => {
    // Spec section 8 expected a paywall with nothing to parse. The page served to a
    // signed-out request still includes the full Recipe node, so it imports.
    const [recipe] = extract('nytcooking.html', 'https://cooking.nytimes.com/');
    expect((recipe?.snapshot as { isAccessibleForFree: unknown }).isAccessibleForFree).toBe(false);
    expect(recipe).toMatchObject({ title: 'Best Chocolate Chip Cookies', servings: 18 });
    expect(recipe?.ingredients).toHaveLength(11);
    expect(recipe?.instructions).toHaveLength(4);
  });

  test('every JSON-LD page parses cleanly through the ingredient parser', () => {
    for (const file of [
      'allrecipes.html',
      'seriouseats.html',
      'minimalistbaker-wprm.html',
      'bonappetit.html',
      'simplyrecipes.html',
      'kingarthurbaking.html',
      'pinchofyum-tasty.html',
      'nytcooking.html',
    ]) {
      const [recipe] = extract(file, 'https://example.com/');
      const parsed = parseIngredients(recipe!.ingredients);
      expect(parsed.length, file).toBeGreaterThanOrEqual(recipe!.ingredients.length - 2);
      expect(
        parsed.every((row) => row.name.trim().length > 0),
        file,
      ).toBe(true);
    }
  });
});

describe('real pages without a JSON-LD recipe', () => {
  test('foodnetwork: the site blocked the fetch with a 403 page, so there is nothing to extract', () => {
    expect(extract('foodnetwork-403.html', 'https://www.foodnetwork.com/')).toEqual([]);
  });

  test('smittenkitchen: older markup has no JSON-LD (the microdata tier, P1-08, handles it)', () => {
    expect(extract('smittenkitchen.html', 'https://smittenkitchen.com/')).toEqual([]);
  });
});
