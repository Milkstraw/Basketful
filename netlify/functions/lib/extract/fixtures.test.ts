// @vitest-environment node
// The extraction tiers against saved pages from real sites (spec section 8, phase 1).
// Sources and fetch notes: __fixtures__/README.md.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseIngredients } from '@/lib/ingredients/parse';
import { extractRecipes } from './index';
import { extractJsonLd } from './jsonld';

const read = (file: string) =>
  readFileSync(resolve('netlify/functions/lib/extract/__fixtures__', file), 'utf8');

function extract(file: string, url: string) {
  return extractJsonLd(read(file), url);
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

  test('mealime: JSON-LD with no amounts on pantry lines, steps that name them', () => {
    const [recipe] = extract(
      'mealime.html',
      'https://www.mealime.com/recipes/thai-chicken-zucchini-noodle-salad-spicy-peanut-sauce/2825',
    );
    expect(recipe).toMatchObject({
      title: 'Thai Chicken & Zucchini Noodle Salad with Spicy Peanut Sauce',
      servings: 4,
      cookMinutes: 45,
      recipeCuisine: ['Thai'],
    });
    expect(recipe?.ingredients).toHaveLength(14);
    expect(recipe?.ingredients[1]).toBe('1 ½ lb chicken breasts, boneless skinless');
    expect(recipe?.instructions).toHaveLength(9);
    const parsed = parseIngredients(recipe!.ingredients);
    expect(parsed).toHaveLength(14);
    expect(parsed.find((l) => l.raw_text === 'natural peanut butter')).toMatchObject({
      quantity: null,
      name: 'natural peanut butter',
    });
    expect(parsed.find((l) => l.raw_text.startsWith('2 (1 inch)'))).toMatchObject({
      quantity: 2,
      name: 'ginger root',
    });
  });

  test('recipetineats (WordPress Recipe Maker): trailing parentheticals, dual amounts, EACH', () => {
    const [recipe] = extract(
      'recipetineats-wprm.html',
      'https://www.recipetineats.com/ground-beef-tacos-recipe/',
    );
    expect(recipe).toMatchObject({ title: 'Old School Beef Taco recipe', servings: 4 });
    expect(recipe?.ingredients).toHaveLength(19);
    // The prep sits in a trailing parenthetical and the amount is given twice.
    expect(recipe?.ingredients[4]).toBe('500 g / 1 lb beef (, ground / mince (Note 2))');
    const parsed = parseIngredients(recipe!.ingredients);
    // EACH turns two lines into five rows, so 19 lines become 22.
    expect(parsed).toHaveLength(22);
    expect(parsed.map((l) => l.name)).toEqual([
      'crispy taco shells',
      'oil',
      'garlic cloves',
      'onion',
      'beef',
      'tomato paste',
      'water',
      'garlic powder',
      'onion powder',
      'dried oregano',
      'cumin powder',
      'paprika',
      'cayenne pepper',
      'salt',
      'black pepper',
      'Shredded cheese',
      'Shredded iceberg lettuce',
      'tomatoes',
      'red or white onion',
      'Sour cream',
      'Taco sauce',
      'Other: coriander/cilantro',
    ]);
    // No stray bracket lands in a name or a note.
    expect(parsed.filter((l) => /[()]/.test(l.name))).toEqual([]);
    // The page gives every amount twice; each user gets the author's own number
    // in their system rather than a conversion of the other one.
    expect(parsed.find((l) => l.name === 'beef')).toMatchObject({
      quantity: 1,
      unit: 'lb',
      prep_note: 'ground / mince (Note 2)',
    });
    const metric = parseIngredients(recipe!.ingredients, 'metric');
    expect(metric.find((l) => l.name === 'beef')).toMatchObject({ quantity: 500, unit: 'g' });
    expect(metric.find((l) => l.name === 'water')).toMatchObject({ quantity: 65, unit: 'ml' });
    expect(parsed.find((l) => l.name === 'water')).toMatchObject({ quantity: 0.25, unit: 'cup' });
    expect(parsed.find((l) => l.name === 'Taco sauce')).toMatchObject({ is_optional: true });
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
    // Both amounts are the same flour, so each user gets the one they read in and
    // the other leaves the name.
    const [flour] = parseIngredients(recipe!.ingredients);
    expect(flour).toMatchObject({
      quantity: 3,
      unit: 'cup',
      name: 'King Arthur Unbleached All-Purpose Flour',
    });
    const [metricFlour] = parseIngredients(recipe!.ingredients, 'metric');
    expect(metricFlour).toMatchObject({
      quantity: 360,
      unit: 'g',
      name: 'King Arthur Unbleached All-Purpose Flour',
    });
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

  test('smittenkitchen: older markup has no JSON-LD', () => {
    expect(extract('smittenkitchen.html', 'https://smittenkitchen.com/')).toEqual([]);
  });
});

describe('real pages through the full tier chain', () => {
  test('smittenkitchen: Jetpack microdata, method from the h-recipe container, og:image', () => {
    const [recipe, ...rest] = extractRecipes(
      read('smittenkitchen.html'),
      'https://smittenkitchen.com/2007/09/tortilla-de-patatas/',
    );
    expect(rest).toEqual([]);
    expect(recipe).toMatchObject({
      confidence: 'high',
      source: 'microdata',
      title: 'Tortilla de Patatas (Tortilla Española)',
      servings: 8,
      ingredients: [
        '1 1/4 to 1 1/2 pounds (3 to 4) yukon gold potatoes',
        '1 small white or yellow onion',
        '1 cup olive oil',
        '7 large eggs',
        'Salt and freshly ground black pepper (don’t skimp)',
      ],
      image:
        'https://i0.wp.com/smittenkitchen.com/wp-content/uploads/2007/09/tortilla-de-patatas-1-scaled.jpg?fit=1200%2C800&quality=89&ssl=1',
    });
    expect(recipe?.instructions[0]?.text).toMatch(/^Prepare potatoes and onions: Peel potatoes/);
    expect(recipe?.instructions.length).toBeGreaterThanOrEqual(5);
    expect(parseIngredients(recipe!.ingredients)).toHaveLength(5);
  });

  test('foodnetwork 403 page: confidence none, with the title the page had', () => {
    const [recipe] = extractRecipes(read('foodnetwork-403.html'), 'https://www.foodnetwork.com/');
    expect(recipe).toMatchObject({ confidence: 'none', source: 'none', ingredients: [] });
  });

  test('every JSON-LD page keeps its tier and has an image', () => {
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
      const [recipe] = extractRecipes(read(file), 'https://example.com/');
      expect(recipe?.source, file).toBe('jsonld');
      expect(recipe?.image, file).toMatch(/^https:\/\//);
    }
  });
});

describe('recipe card notes (P5-10)', () => {
  const notesOf = (file: string) => extractRecipes(read(file), 'https://example.com/')[0]?.notes;

  test('the two WP Recipe Maker pages keep their notes, whole', () => {
    expect(notesOf('minimalistbaker-wprm.html')).toContain('garlic-infused oil');
    const long = notesOf('recipetineats-wprm.html');
    expect(long).toContain('Taco Shells');
    expect(long?.length).toBeGreaterThan(1000);
  });

  test('every other page has null notes', () => {
    for (const file of [
      'allrecipes.html',
      'seriouseats.html',
      'bonappetit.html',
      'simplyrecipes.html',
      'kingarthurbaking.html',
      'nytcooking.html',
      'smittenkitchen.html',
      'pinchofyum-tasty.html',
    ]) {
      expect(notesOf(file), file).toBeNull();
    }
  });
});
