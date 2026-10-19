import { describe, expect, test } from 'vitest';
import { extractRecipes } from './index';
import { extractFromText, extractPlainText, SNAPSHOT_TEXT_LIMIT, textMinutes } from './text';

// What Safari puts on the clipboard when you select a WP Recipe Maker card on
// a phone: buttons, checkboxes, and labels on their own lines.
const WPRM_COPY = `Creamy Tomato Soup
5 from 23 votes
Print Recipe Pin Recipe
A weeknight soup from the pantry.
Prep Time
10
minutes
Cook Time
30
minutes
Servings
4
people
Ingredients
1x2x3x
US CustomaryMetric
▢ 2 tablespoons olive oil
▢ 1 onion (, finely chopped)
For the topping:
▢ ½ cup cream
Instructions
1. Heat the oil in a large pot.
2. Add the onion and cook until soft.
Step 3: Stir in the cream.
Notes
Freezes well for a month.
Nutrition
Calories: 210kcal
`;

test('#102: drops the cost a recipe card prints after each ingredient', () => {
  const recipe = extractPlainText(
    [
      'Greek Chicken Soup',
      'Ingredients',
      '1 Tbsp olive oil $0.17',
      '1 yellow onion diced, $1.02',
      '1 lb. chicken breasts boneless & skinless, $2.57*',
      '6 cups chicken broth $0.76**',
      '1 can tomatoes (save $1 with store brand)',
      'Instructions',
      '1. Simmer.',
    ].join('\n'),
  );
  expect(recipe.ingredients).toEqual([
    '1 Tbsp olive oil',
    '1 yellow onion diced',
    '1 lb. chicken breasts boneless & skinless',
    '6 cups chicken broth',
    '1 can tomatoes (save $1 with store brand)',
  ]);
});

describe('extractPlainText', () => {
  test('reads a copied recipe card: title, meta, ingredients with sections, numbered steps, notes', () => {
    const r = extractPlainText(WPRM_COPY);
    expect(r).toMatchObject({
      confidence: 'low',
      source: 'heuristic',
      title: 'Creamy Tomato Soup',
      servings: 4,
      prepMinutes: 10,
      cookMinutes: 30,
      ingredients: [
        '2 tablespoons olive oil',
        '1 onion (, finely chopped)',
        'For the topping:',
        '½ cup cream',
      ],
      instructions: [
        { text: 'Heat the oil in a large pot.' },
        { text: 'Add the onion and cook until soft.' },
        { text: 'Stir in the cream.' },
      ],
      notes: 'Freezes well for a month.',
      image: null,
    });
    expect(r.snapshot).toEqual({ text: WPRM_COPY });
  });

  test('labels and values on one line, colons on headings, bullets and a bare "For the" section', () => {
    const r = extractPlainText(
      [
        'Lentil Soup',
        'Serves: 6',
        'Prep time: 15 mins',
        'Total time: 1 hr 5 min',
        '',
        'Ingredients:',
        '- 1 cup lentils',
        '• 4 cups stock',
        'For the garnish',
        '* parsley',
        '',
        'Directions:',
        'Rinse the lentils.',
        'Sauce:',
        'Simmer for 40 minutes.',
      ].join('\r\n'),
    );
    expect(r.servings).toBe(6);
    expect(r.prepMinutes).toBe(15);
    expect(r.totalMinutes).toBe(65);
    expect(r.ingredients).toEqual(['1 cup lentils', '4 cups stock', 'For the garnish:', 'parsley']);
    expect(r.instructions).toEqual([
      { text: 'Rinse the lentils.' },
      { section: 'Sauce', text: 'Simmer for 40 minutes.' },
    ]);
  });

  test('a step that starts with an amount keeps it', () => {
    const r = extractPlainText('Eggs\nIngredients\n2 eggs\nMethod\n2 eggs go in the pan first.');
    expect(r.instructions).toEqual([{ text: '2 eggs go in the pan first.' }]);
  });

  test('stops at a second ingredients heading: the next recipe on the page', () => {
    const r = extractPlainText(
      'Soup\nIngredients\n1 cup stock\nInstructions\nHeat.\nBread\nIngredients\n2 cups flour',
    );
    expect(r.ingredients).toEqual(['1 cup stock']);
    // "Bread" is the next recipe's title, not a step.
    expect(r.instructions).toEqual([{ text: 'Heat.' }]);
    const withNotes = extractPlainText(
      'Soup\nIngredients\n1 cup stock\nInstructions\nHeat.\nNotes\nGood.\nBread\nIngredients\nflour',
    );
    expect(withNotes.notes).toBe('Good.');
  });

  test('values on the line after the label, with or without the unit beside the number', () => {
    const r = extractPlainText(
      'Soup\nPrep Time\n10 minutes\nTotal Time\n1\nhour\n5\nminutes\nServings\n4 people\nIngredients\nsalt',
    );
    expect(r).toMatchObject({ prepMinutes: 10, totalMinutes: 65, servings: 4 });
  });

  test('a title or description that starts with Time, Makes or Serves is not read as a value', () => {
    const r = extractPlainText(
      'Time-Saver Chili\nMakes a great lunch.\nIngredients\n1 can beans\nMethod\nHeat.',
    );
    expect(r).toMatchObject({ title: 'Time-Saver Chili', servings: null, yieldText: null });
  });

  test('no ingredients heading, or a heading with nothing under it, is nothing found', () => {
    const none = extractPlainText('Just a story about my grandmother.\nShe liked soup.');
    expect(none).toMatchObject({
      confidence: 'none',
      title: 'Just a story about my grandmother.',
      ingredients: [],
    });
    expect(extractPlainText('Soup\nIngredients\nSauce:\nInstructions\nHeat.').confidence).toBe(
      'none',
    );
  });

  test('the snapshot keeps the paste, cut to the limit', () => {
    const long = `Soup\nIngredients\n1 cup stock\n${'x'.repeat(SNAPSHOT_TEXT_LIMIT)}`;
    const snapshot = extractPlainText(long).snapshot as { text: string };
    expect(snapshot.text).toHaveLength(SNAPSHOT_TEXT_LIMIT);
  });
});

describe('textMinutes', () => {
  test.each([
    ['15 minutes', 15],
    ['1 hour 30 mins', 90],
    ['1 hr 5 min', 65],
    ['2 hours', 120],
    ['1h30m', 90],
    ['1 hr 30', 90],
    ['45', 45],
    ['soon', null],
    ['0 minutes', null],
  ])('%s', (value, minutes) => expect(textMinutes(value)).toBe(minutes));
});

describe('extractFromText', () => {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: 'Soup',
    recipeIngredient: ['1 cup stock'],
    recipeInstructions: [{ '@type': 'HowToStep', text: 'Heat.' }],
    image: '/soup.jpg',
  };
  const source = `<html><head><script type="application/ld+json">${JSON.stringify(jsonLd)}</script></head><body><p>Soup</p></body></html>`;

  test('pasted page source reads the same as importing that page', () => {
    expect(extractFromText(source, 'https://example.com/soup')).toEqual(
      extractRecipes(source, 'https://example.com/soup'),
    );
  });

  test('a bare JSON-LD document reads as structured data', () => {
    const [r] = extractFromText(JSON.stringify(jsonLd), null);
    expect(r).toMatchObject({
      confidence: 'high',
      source: 'jsonld',
      title: 'Soup',
      ingredients: ['1 cup stock'],
    });
  });

  test('source with no recipe in it is nothing found, and keeps the paste as its snapshot', () => {
    const [r] = extractFromText('<html><body><h1>About us</h1></body></html>', null);
    expect(r).toMatchObject({ confidence: 'none', title: 'About us' });
    expect(r!.snapshot).toEqual({ text: '<html><body><h1>About us</h1></body></html>' });
  });

  test('plain text goes to the line reader', () => {
    const [r] = extractFromText(WPRM_COPY, null);
    expect(r).toMatchObject({ confidence: 'low', title: 'Creamy Tomato Soup' });
  });
});

// #102: a meal-kit card (Mealime) as the PDF reader lays it out.
describe('extractPlainText: a meal-kit card', () => {
  const CARD = [
    'Chicken Orzo Skillet',
    '35 minutes | 4 servings',
    'Find cookware',
    "chef's knife",
    'large pot',
    'Grab ingredients',
    '1 ½ lb chicken breasts, boneless skinless',
    '10 oz orzo pasta',
    'butter, unsalted',
    'salt',
    'Cook & enjoy',
    '1. Fill a large pot with hot water; cover and bring to a boil.',
    'Uncover, add salt and orzo. Cook until tender, 8-10 minutes.',
    'Drain and set aside.',
    '1 tsp salt',
    '10 oz orzo pasta',
    '2. Add butter and chicken; cook, stirring',
    'frequently, until golden, about 5 minutes.',
    '4 tsp butter, unsalted',
    '1 ½ lb chicken breasts, boneless skinless',
  ].join('\n');

  test('"Grab ingredients" and "Cook & enjoy" open the lists; the cookware is left out', () => {
    const r = extractPlainText(CARD);
    expect(r.ingredients).toEqual([
      '1 ½ lb chicken breasts, boneless skinless',
      '10 oz orzo pasta',
      'butter, unsalted',
      'salt',
    ]);
    expect(r.title).toBe('Chicken Orzo Skillet');
  });

  test("numbered steps keep their wrapped lines and leave out each step's own ingredients", () => {
    expect(extractPlainText(CARD).instructions).toEqual([
      {
        text: 'Fill a large pot with hot water; cover and bring to a boil. Uncover, add salt and orzo. Cook until tender, 8-10 minutes. Drain and set aside.',
      },
      { text: 'Add butter and chicken; cook, stirring frequently, until golden, about 5 minutes.' },
    ]);
  });

  test('"4 servings" after its number is read', () => {
    expect(extractPlainText(CARD).servings).toBe(4);
  });

  test('a line that starts with a number but is no ingredient stays in its step', () => {
    const r = extractPlainText(
      [
        'Ingredients',
        '1 cup rice',
        'Instructions',
        '1. Heat the oven to',
        '200C and bake the rice',
      ].join('\n'),
    );
    expect(r.instructions).toEqual([{ text: 'Heat the oven to 200C and bake the rice' }]);
  });

  test('after a bare "Step 2" line, the next line is that step', () => {
    const r = extractPlainText(
      [
        'Ingredients',
        '1 cup rice',
        'Instructions',
        'Step 1',
        'Rinse the rice.',
        'Step 2',
        'Cook it.',
      ].join('\n'),
    );
    expect(r.instructions).toEqual([{ text: 'Rinse the rice.' }, { text: 'Cook it.' }]);
  });

  test('steps without numbers are one a line, as before', () => {
    const r = extractPlainText(
      ['Ingredients', '1 cup rice', 'Instructions', 'Rinse the rice.', 'Cook it.'].join('\n'),
    );
    expect(r.instructions).toEqual([{ text: 'Rinse the rice.' }, { text: 'Cook it.' }]);
  });
});
