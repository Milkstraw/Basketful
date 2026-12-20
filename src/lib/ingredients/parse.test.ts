import { describe, expect, test } from 'vitest';
import { buildAliasIndex, normalizeListName } from './normalize';
import { parseIngredientLine, parseIngredients, PREP_AFTER_NAME } from './parse';

// Spec section 10, lib/ingredients/parse.ts, plus the section 6 quirks.
describe('spec section 10', () => {
  test('quantity, unit, name, and prep', () => {
    expect(parseIngredientLine('2 cups all-purpose flour, sifted')).toEqual([
      {
        raw_text: '2 cups all-purpose flour, sifted',
        quantity: 2,
        quantity_max: null,
        unit: 'cup',
        name: 'all-purpose flour',
        prep_note: 'sifted',
        is_optional: false,
      },
    ]);
  });

  test('unicode and mixed fractions', () => {
    expect(parseIngredientLine('½ tsp salt')[0]).toMatchObject({ quantity: 0.5, unit: 'tsp' });
    expect(parseIngredientLine('1 1/2 cups milk')[0]).toMatchObject({
      quantity: 1.5,
      unit: 'cup',
      name: 'milk',
    });
  });

  test('ranges', () => {
    expect(parseIngredientLine('2-3 cloves garlic, minced')[0]).toMatchObject({
      quantity: 2,
      quantity_max: 3,
      unit: 'clove',
      name: 'garlic',
      prep_note: 'minced',
    });
  });

  test('parenthetical package size', () => {
    const [line] = parseIngredientLine('1 (14 oz) can black beans, drained');
    expect(line).toMatchObject({ quantity: 1, unit: 'can', name: 'black beans' });
    expect(line?.prep_note).toContain('14 oz');
    expect(line?.prep_note).toContain('drained');
  });

  test('salt and pepper to taste is two ingredients with no quantity', () => {
    const lines = parseIngredientLine('salt and pepper to taste');
    expect(lines.map((l) => [l.name, l.quantity, l.prep_note])).toEqual([
      ['salt', null, 'to taste'],
      ['pepper', null, 'to taste'],
    ]);
    expect(lines.every((l) => l.raw_text === 'salt and pepper to taste')).toBe(true);
  });

  test('juice of 1 lemon', () => {
    expect(parseIngredientLine('juice of 1 lemon')[0]).toMatchObject({
      quantity: 1,
      name: 'lemon',
      prep_note: 'juice of',
    });
  });

  test('section header is not an ingredient', () => {
    expect(parseIngredientLine('For the sauce:')).toEqual([]);
    expect(parseIngredients(['For the sauce:'])).toEqual([]);
  });

  test('Optional: prefix', () => {
    expect(parseIngredientLine('Optional: chopped cilantro')[0]).toMatchObject({
      name: 'chopped cilantro',
      is_optional: true,
    });
  });
});

describe('more quirks', () => {
  test('optional as a parenthetical or trailing note', () => {
    expect(parseIngredientLine('1 lb chicken thighs (optional)')[0]).toMatchObject({
      name: 'chicken thighs',
      prep_note: null,
      is_optional: true,
    });
    expect(parseIngredientLine('1/4 cup pecans, toasted, optional')[0]).toMatchObject({
      name: 'pecans',
      prep_note: 'toasted',
      is_optional: true,
    });
  });

  test('to taste without a quantity', () => {
    expect(parseIngredientLine('Kosher salt, to taste')[0]).toMatchObject({
      quantity: null,
      name: 'Kosher salt',
      prep_note: 'to taste',
    });
  });

  test('size words stay in the name, not the unit', () => {
    expect(parseIngredientLine('2 large eggs')[0]).toMatchObject({
      quantity: 2,
      unit: null,
      name: 'large eggs',
    });
  });

  test('units map to the short forms lib/units.ts uses', () => {
    const units = [
      '1 tablespoon oil',
      '8 fl oz stock',
      '12 ounces pasta',
      '2 pounds beef',
      '500 g flour',
      '1 kg potatoes',
      '250 ml cream',
      '1 liter water',
      '1 quart milk',
    ].map((s) => parseIngredientLine(s)[0]?.unit);
    expect(units).toEqual(['tbsp', 'fl oz', 'oz', 'lb', 'g', 'kg', 'ml', 'l', 'quart']);
  });

  test('zest of and word ranges', () => {
    expect(parseIngredientLine('zest of 2 limes')[0]).toMatchObject({
      quantity: 2,
      name: 'limes',
      prep_note: 'zest of',
    });
    expect(parseIngredientLine('1 1/2 to 2 cups broth')[0]).toMatchObject({
      quantity: 1.5,
      quantity_max: 2,
      unit: 'cup',
    });
  });

  test('"For ..." with an ingredient after it is not a header', () => {
    expect(parseIngredientLine('For garnish: fresh parsley')[0]).toMatchObject({
      name: 'fresh parsley',
      prep_note: 'for garnish',
    });
    expect(parseIngredientLine('For serving, lime wedges')[0]).toMatchObject({
      name: 'lime wedges',
      prep_note: 'for serving',
    });
    expect(parseIngredientLine('For the sauce')).toEqual([]);
    expect(parseIngredientLine('Sauce:')).toEqual([]);
  });

  test('bullets and blank lines are ignored', () => {
    expect(parseIngredients(['', '  ', '- 1 onion', '• 2 carrots']).map((l) => l.name)).toEqual([
      'onion',
      'carrots',
    ]);
  });
});

// WP Recipe Maker output, as recipetineats.com and minimalistbaker.com write it.
describe('trailing parentheticals', () => {
  test('the prep is lifted out, leading comma and all', () => {
    expect(parseIngredientLine('1  onion (, finely chopped)')[0]).toMatchObject({
      quantity: 1,
      name: 'onion',
      prep_note: 'finely chopped',
    });
    expect(parseIngredientLine('2 cups flour (sifted)')[0]).toMatchObject({
      unit: 'cup',
      name: 'flour',
      prep_note: 'sifted',
    });
  });

  test('a note that is only a parenthetical unwraps once', () => {
    expect(parseIngredientLine('Shredded cheese ((Note 3))')[0]).toMatchObject({
      name: 'Shredded cheese',
      prep_note: 'Note 3',
    });
    expect(parseIngredientLine('Taco sauce ((optional))')[0]).toMatchObject({
      name: 'Taco sauce',
      prep_note: null,
      is_optional: true,
    });
  });

  test('a genuinely nested parenthetical is kept whole', () => {
    expect(
      parseIngredientLine('2 cloves garlic (minced (or sub 2 Tbsp garlic-infused oil*))')[0],
    ).toMatchObject({
      unit: 'clove',
      name: 'garlic',
      prep_note: 'minced (or sub 2 Tbsp garlic-infused oil*)',
    });
  });

  test('commas inside the parenthetical do not split the prep', () => {
    expect(
      parseIngredientLine('1/4 tsp cayenne pepper ((adjust spiciness to taste, can skip))')[0],
    ).toMatchObject({
      quantity: 0.25,
      unit: 'tsp',
      name: 'cayenne pepper',
      prep_note: 'adjust spiciness to taste, can skip',
    });
  });

  test('a line that is nothing but a parenthetical keeps its text', () => {
    expect(parseIngredientLine('(Note 1)')[0]).toMatchObject({ name: '(Note 1)' });
  });

  test('salt and pepper still splits, and keeps the parenthetical', () => {
    expect(
      parseIngredientLine('Salt and pepper (, to taste)').map((l) => [l.name, l.prep_note]),
    ).toEqual([
      ['salt', 'to taste'],
      ['pepper', 'to taste'],
    ]);
  });
});

describe('dual metric and imperial amounts', () => {
  test("the amount in the reader's system wins, the other leaves the name", () => {
    const beef = '500 g / 1 lb   beef (, ground / mince (Note 2))';
    expect(parseIngredientLine(beef, 'us')[0]).toMatchObject({
      quantity: 1,
      unit: 'lb',
      name: 'beef',
      prep_note: 'ground / mince (Note 2)',
    });
    expect(parseIngredientLine(beef, 'metric')[0]).toMatchObject({
      quantity: 500,
      unit: 'g',
      name: 'beef',
    });
  });

  test('either order, and US when no system is given', () => {
    expect(parseIngredientLine('1/4 cup / 65ml  water', 'us')[0]).toMatchObject({
      quantity: 0.25,
      unit: 'cup',
      name: 'water',
    });
    expect(parseIngredientLine('1/4 cup / 65ml  water', 'metric')[0]).toMatchObject({
      quantity: 65,
      unit: 'ml',
      name: 'water',
    });
    // Spec section 11: US by default, matching user_settings.unit_system.
    expect(parseIngredientLine('1 lb / 500 g beef')[0]).toMatchObject({ quantity: 1, unit: 'lb' });
    expect(parseIngredientLine('1 lb / 500 g beef', 'metric')[0]).toMatchObject({
      quantity: 500,
      unit: 'g',
    });
  });

  test('a bracketed alternate counts too, and never stays in the name', () => {
    const flour = '3 cups (360g) King Arthur Unbleached All-Purpose Flour';
    expect(parseIngredientLine(flour, 'us')[0]).toMatchObject({
      quantity: 3,
      unit: 'cup',
      name: 'King Arthur Unbleached All-Purpose Flour',
    });
    expect(parseIngredientLine(flour, 'metric')[0]).toMatchObject({
      quantity: 360,
      unit: 'g',
      name: 'King Arthur Unbleached All-Purpose Flour',
    });
    expect(parseIngredientLine('1 tbsp (15 ml) vanilla', 'metric')[0]).toMatchObject({
      quantity: 15,
      unit: 'ml',
      name: 'vanilla',
    });
  });

  test('a bracketed package size is not an alternate amount', () => {
    // Spec section 10: the size is a note and "can" is the unit, in either system.
    for (const system of ['us', 'metric'] as const) {
      expect(parseIngredientLine('1 (14 oz) can black beans, drained', system)[0]).toMatchObject({
        quantity: 1,
        unit: 'can',
        name: 'black beans',
      });
    }
  });

  test('other package words keep the size out of the name', () => {
    // #154: parse-ingredient 3.1 reads the unit after the bracket; "pkg." ends in a full stop.
    for (const system of ['us', 'metric'] as const) {
      for (const line of ['2 (8 oz) packages cream cheese', '2 (8 oz) pkg. cream cheese']) {
        expect(parseIngredientLine(line, system)[0]).toMatchObject({
          quantity: 2,
          unit: 'package',
          name: 'cream cheese',
          prep_note: '8 oz',
        });
      }
    }
  });

  test('an alternate amount with no spaces around the slash counts too', () => {
    // #154: parse-ingredient 3.1 finds the unit before an unspaced slash, as NYT writes it.
    const butter = '1/2 cup/113 grams unsalted butter, at room temperature';
    expect(parseIngredientLine(butter, 'us')[0]).toMatchObject({
      quantity: 0.5,
      unit: 'cup',
      name: 'unsalted butter',
    });
    expect(parseIngredientLine(butter, 'metric')[0]).toMatchObject({
      quantity: 113,
      unit: 'g',
      name: 'unsalted butter',
    });
    // A third amount is left in the name: only the first alternate is taken.
    const stick = '8 tablespoons/114 grams/1 stick unsalted butter';
    expect(parseIngredientLine(stick, 'us')[0]).toMatchObject({
      quantity: 8,
      unit: 'tbsp',
      name: '/1 stick unsalted butter',
    });
    expect(parseIngredientLine(stick, 'metric')[0]).toMatchObject({
      quantity: 114,
      unit: 'g',
      name: '/1 stick unsalted butter',
    });
  });

  test('one amount alone is left as written, for display to convert', () => {
    // Spec 4.7: nothing to choose between, so the stored unit does not change.
    expect(parseIngredientLine('2 cups flour', 'metric')[0]).toMatchObject({
      quantity: 2,
      unit: 'cup',
    });
    expect(parseIngredientLine('500 g beef', 'us')[0]).toMatchObject({ quantity: 500, unit: 'g' });
  });

  test('a slash inside a name is left alone', () => {
    expect(parseIngredientLine('1/2  red or white onion (, chopped)')[0]).toMatchObject({
      quantity: 0.5,
      name: 'red or white onion',
      prep_note: 'chopped',
    });
    expect(parseIngredientLine('2 tbsp coriander/cilantro')[0]).toMatchObject({
      unit: 'tbsp',
      name: 'coriander/cilantro',
    });
  });
});

describe('EACH shares one amount across several ingredients', () => {
  test('one row per name, same quantity and unit', () => {
    expect(
      parseIngredientLine('1 tsp EACH garlic powder, onion powder, dried oregano').map((l) => [
        l.quantity,
        l.unit,
        l.name,
      ]),
    ).toEqual([
      [1, 'tsp', 'garlic powder'],
      [1, 'tsp', 'onion powder'],
      [1, 'tsp', 'dried oregano'],
    ]);
    expect(parseIngredientLine('2 tsp EACH cumin powder, paprika')).toHaveLength(2);
  });

  test('"each" with one name is just that ingredient', () => {
    expect(parseIngredientLine('1 tsp each cumin')).toHaveLength(1);
    expect(parseIngredientLine('1 tsp each cumin')[0]).toMatchObject({
      unit: 'tsp',
      name: 'cumin',
    });
  });

  test('"each of a and b" splits on the conjunction too', () => {
    expect(parseIngredientLine('1 tsp each of salt and pepper').map((l) => l.name)).toEqual([
      'salt',
      'pepper',
    ]);
  });
});

describe('parseIngredients', () => {
  test('headers set the section for the lines after them, positions are 0..n', () => {
    const text = `2 cups flour
For the glaze:
1 cup powdered sugar
salt and pepper to taste`;
    expect(parseIngredients(text).map((l) => [l.position, l.section, l.name])).toEqual([
      [0, null, 'flour'],
      [1, 'For the glaze', 'powdered sugar'],
      [2, 'For the glaze', 'salt'],
      [3, 'For the glaze', 'pepper'],
    ]);
  });
});

// Mealime and other scaling sites: an amount that fits no one unit is a sum.
describe('compound amounts', () => {
  const amount = (line: string) => {
    const [row] = parseIngredientLine(line);
    return [row!.quantity, row!.unit, row!.name];
  };

  test("the second amount is added in the first amount's unit", () => {
    expect(amount('¼ cup + 2 tbsp almond flour')).toEqual([0.375, 'cup', 'almond flour']);
    expect(amount('1/4 cup + 2 tbsp almond flour')).toEqual([0.375, 'cup', 'almond flour']);
    expect(amount('2 tbsp + 2 tsp low sodium soy sauce')).toEqual([
      2.667,
      'tbsp',
      'low sodium soy sauce',
    ]);
    expect(amount('1 cup plus 2 tablespoons flour')).toEqual([1.125, 'cup', 'flour']);
    expect(amount('1 lb + 4 oz ground beef')).toEqual([1.25, 'lb', 'ground beef']);
    expect(amount('100 ml + 1 tbsp milk')).toEqual([114.788, 'ml', 'milk']);
  });

  test('raw text and prep survive', () => {
    expect(parseIngredientLine('¼ cup + 2 tbsp almond flour, sifted')).toEqual([
      {
        raw_text: '¼ cup + 2 tbsp almond flour, sifted',
        quantity: 0.375,
        quantity_max: null,
        unit: 'cup',
        name: 'almond flour',
        prep_note: 'sifted',
        is_optional: false,
      },
    ]);
  });

  test('a sum after a bracketed alternate amount is added too', () => {
    expect(amount('1 cup (120 g) plus 2 tablespoons flour')).toEqual([1.125, 'cup', 'flour']);
    expect(amount('1 cup plus 2 tablespoons (135 g) flour')).toEqual([1.125, 'cup', 'flour']);
  });

  test('amounts of different kinds are not added', () => {
    expect(amount('1 cup + 2 oz cheese')).toEqual([1, 'cup', '+ 2 oz cheese']);
  });
});

// #116: prep written after the name with no comma, as Budget Bytes writes it.
describe('#116: prep after the name, with no comma', () => {
  const split = (line: string) => {
    const [row] = parseIngredientLine(line);
    return [row!.name, row!.prep_note];
  };

  test.each([
    ['1 yellow onion diced', 'yellow onion', 'diced'],
    ['2 carrots sliced into halfmoons', 'carrots', 'sliced into halfmoons'],
    ['2 ribs celery diced', 'ribs celery', 'diced'],
    ['2 garlic cloves minced', 'garlic cloves', 'minced'],
    ['1 lb. chicken breasts boneless & skinless', 'chicken breasts', 'boneless & skinless'],
    ['½ cup long grain white rice uncooked', 'long grain white rice', 'uncooked'],
    ['1 large lemon juiced, (¼ cup lemon juice)', 'large lemon', 'juiced, ¼ cup lemon juice'],
    ['½ tsp salt or to taste', 'salt', 'or to taste'],
    ['¼ tsp black pepper freshly cracked', 'black pepper', 'freshly cracked'],
    ['2 Tbsp fresh parsley chopped', 'fresh parsley', 'chopped'],
  ])('%s', (line, name, prep) => {
    expect(split(line)).toEqual([name, prep]);
  });

  test.each([
    ['1/2 cup water chestnuts drained and chopped', 'water chestnuts', 'drained and chopped'],
    ['1 lb shrimp peeled and deveined', 'shrimp', 'peeled and deveined'],
    ['2 tbsp butter melted and cooled', 'butter', 'melted and cooled'],
    ['1 cup rice cooked according to the package', 'rice', 'cooked according to the package'],
    ['1 onion thinly sliced on the diagonal', 'onion', 'thinly sliced on the diagonal'],
    ['1 lb carrots sliced 1/4 inch thick', 'carrots', 'sliced 1/4 inch thick'],
    ['1 cup cilantro loosely packed', 'cilantro', 'loosely packed'],
    ['1 cup flour divided', 'flour', 'divided'],
  ])('more prep, a size or a preposition can follow: %s', (line, name, prep) => {
    expect(split(line)).toEqual([name, prep]);
  });

  test('every added word ends a name', () => {
    const added = PREP_AFTER_NAME.filter((w) => !['fresh', 'freshly'].includes(w));
    for (const word of added) expect(split(`1 cup rice ${word}`), word).toEqual(['rice', word]);
  });

  test('"or to taste" is one note, with or without a comma', () => {
    expect(split('½ tsp salt, or to taste')).toEqual(['salt', 'or to taste']);
    expect(split('Kosher salt to taste')).toEqual(['Kosher salt', 'to taste']);
  });

  test('a prep word in front of the name stays in it', () => {
    for (const line of [
      '1 can crushed tomatoes',
      '1/2 cup sliced almonds',
      '1/2 cup chopped walnuts',
      '1 cup chopped fresh parsley',
      '2 tbsp loosely packed fresh basil',
      '2 boneless skinless chicken thighs',
      '1 cup cooked rice',
      '1 lb ground beef',
    ])
      expect(split(line), line).toEqual([
        line.replace(/^[\d/.]+ (?:cup|can|tbsp|lb) |^\d+ /, ''),
        null,
      ]);
  });

  test('a prep word with a noun after it is part of the name', () => {
    expect(split('10 oz frozen chopped spinach')).toEqual(['frozen chopped spinach', null]);
    expect(split('1 can fire-roasted diced tomatoes')).toEqual([
      'fire-roasted diced tomatoes',
      null,
    ]);
    expect(split('2 cups fine fresh bread crumbs')).toEqual(['fine fresh bread crumbs', null]);
  });

  test('the name is never cut to nothing', () => {
    expect(split('1 cup chopped')).toEqual(['chopped', null]);
    expect(split('2 diced')).toEqual(['diced', null]);
    expect(split('or to taste')).toEqual(['or to taste', null]);
  });

  test('no cut inside a clause the name already holds', () => {
    expect(split('1 or 2 sprigs parsley to yield 2 tablespoons chopped')).toEqual([
      'parsley to yield 2 tablespoons chopped',
      null,
    ]);
  });

  test('"packed in oil" and "packed in water" stay in the name: they are what to buy', () => {
    expect(split('3 sun-dried tomatoes packed in oil')).toEqual([
      'sun-dried tomatoes packed in oil',
      null,
    ]);
    expect(split('1 can tuna packed in water')).toEqual(['tuna packed in water', null]);
  });

  test('carrots sliced into halfmoons go on the list as carrots', () => {
    const index = buildAliasIndex([]);
    const list = (line: string) =>
      normalizeListName(parseIngredientLine(line)[0]!.name, index).name;
    expect(list('2 carrots sliced into halfmoons')).toBe(list('3 carrots'));
  });
});
