// #74: one test per rule in docs/specs/74-step-ingredients.md. The sample
// recipes are written for these tests; none of them is household data.
import { describe, expect, test } from 'vitest';
import {
  cardName,
  matchStepIngredients,
  type MatchCatalogRow,
  type MatchIngredient,
} from './stepMatch';
import { parseIngredients } from './parse';

const ing = (name: string, raw: string | null = name): MatchIngredient => ({
  name,
  raw_text: raw,
});
const cat = (
  canonical_name: string,
  aliases: string[] = [],
  category: string | null = null,
): MatchCatalogRow => ({ canonical_name, aliases, category });

/** Labels each step uses, in order. (A step's mentions are tested under M8.) */
function lists(
  steps: string[],
  ingredients: MatchIngredient[],
  catalog: MatchCatalogRow[] = [],
): string[][] {
  return matchStepIngredients(
    steps.map((text) => ({ text })),
    ingredients,
    catalog,
  ).steps.map((rows) => rows.filter((r) => r.role === 'use').map((r) => r.label));
}
/** The labels one step uses. */
const one = (step: string, ingredients: MatchIngredient[], catalog: MatchCatalogRow[] = []) =>
  lists([step], ingredients, catalog)[0]!;

describe('M1 phrases per ingredient', () => {
  test('the stored name, the card name, and the catalog name and aliases all match', () => {
    expect(
      one('Add the crushed red pepper.', [ing('red pepper flake', 'crushed red pepper')]),
    ).toEqual(['crushed red pepper']);
    expect(
      one('Add the red pepper flakes.', [ing('red pepper flake', 'crushed red pepper')]),
    ).toEqual(['crushed red pepper']);
    const catalog = [cat('green onion', ['spring onion'])];
    expect(
      one('Slice the spring onions.', [ing('green onion', '2 green onions')], catalog),
    ).toEqual(['green onions']);
  });
  test('step words are singularized like names', () => {
    expect(one('Add the carrots and the tomatoes.', [ing('carrot'), ing('tomato')])).toEqual([
      'carrot',
      'tomato',
    ]);
    expect(one('Add the carrot and the tomato.', [ing('carrots'), ing('tomatoes')])).toEqual([
      'carrots',
      'tomatoes',
    ]);
  });
});

describe('M2 describing words are dropped', () => {
  test('natural peanut butter matches peanut butter', () => {
    expect(one('Stir in the peanut butter.', [ing('natural peanut butter')])).toEqual([
      'natural peanut butter',
    ]);
  });
  test('medium zucchini squash matches zucchini squash and zucchini', () => {
    const rows = [ing('medium zucchini squash', '4 medium zucchini squash')];
    expect(one('Add the zucchini squash.', rows)).toHaveLength(1);
    expect(one('Add the zucchini.', rows)).toHaveLength(1);
  });
  test('a describing word alone matches nothing', () => {
    expect(
      one('Add a small bunch of fresh herbs and a medium bowl.', [ing('small bunch cilantro')]),
    ).toEqual([]);
  });
  test('amounts left in a broken name are not words of the name', () => {
    const rows = [ing('to 1/4 tsp. cayenne pepper')];
    expect(one('Cook 1 cut-up chicken in a 4 cup pot.', rows)).toEqual([]);
    expect(one('Add the cayenne pepper.', rows)).toHaveLength(1);
  });
});

describe('M3 longest run first, matched words used up', () => {
  test('egg yolk beats egg', () => {
    expect(one('Whisk in the egg yolks.', [ing('egg'), ing('egg yolk')])).toEqual(['egg yolk']);
    expect(one('Whisk in the eggs.', [ing('egg'), ing('egg yolk')])).toEqual(['egg']);
  });
  test('crushed red pepper beats pepper', () => {
    const rows = [ing('black pepper'), ing('red pepper flake', 'crushed red pepper')];
    expect(one('Add the crushed red pepper.', rows)).toEqual(['crushed red pepper']);
  });
  test('any run of words from the name can match', () => {
    expect(one('Add the ginger.', [ing('ginger root')])).toEqual(['ginger root']);
  });
});

describe('M4 generic words never match alone', () => {
  test('chicken breast matches chicken', () => {
    expect(one('Sear the chicken.', [ing('chicken breast')])).toEqual(['chicken breast']);
  });
  test('juice matches nothing', () => {
    expect(one('Add the juice.', [ing('lime juice'), ing('chicken breast')])).toEqual([]);
  });
  test('a name that is all generic words matches itself', () => {
    expect(one('Add the cloves.', [ing('whole cloves')])).toEqual(['whole cloves']);
  });
});

describe('M5 words that are never an ingredient alone', () => {
  const salt = [ing('salt'), ing('cayenne pepper')];
  test('to', () => {
    expect(one('Preheat the oven to 180C.', salt)).toEqual([]);
  });
  test('colours', () => {
    expect(one('Cook until the onion goes from red to brown.', [ing('red onion')])).toEqual([]);
    expect(one('Fry until golden brown.', [ing('brown sugar')])).toEqual([]);
  });
  test('table', () => {
    expect(one('Set it on the table.', [ing('salt')], [cat('salt', ['table salt'])])).toEqual([]);
  });
  test('sauce', () => {
    expect(one('Mix the special sauce.', [ing('Worcestershire sauce')])).toEqual([]);
  });
  test('vegetable', () => {
    expect(one('Add the onion and vegetables.', [ing('vegetable oil')])).toEqual([]);
  });
  test('baking and cooking', () => {
    expect(one('Line the baking sheet and the cooking pan.', [ing('baking soda')])).toEqual([]);
    expect(one('Whisk in the baking soda.', [ing('baking soda')])).toEqual(['baking soda']);
  });
  test('but a name that contains one still matches whole', () => {
    expect(one('Add the red onion.', [ing('red onion')])).toEqual(['red onion']);
    expect(one('Add the sea salt.', [ing('sea salt')])).toEqual(['sea salt']);
  });
});

describe('M6 shared words', () => {
  test('butter goes to butter, not peanut butter', () => {
    expect(one('Add the butter.', [ing('peanut butter'), ing('butter')])).toEqual(['butter']);
  });
  test('chicken goes to chicken breast over chicken broth', () => {
    expect(one('Add the chicken.', [ing('chicken broth'), ing('chicken breast')])).toEqual([
      'chicken breast',
    ]);
  });
  test('oil goes to the oil the recipe never names elsewhere', () => {
    const rows = [ing('sesame oil'), ing('coconut oil')];
    expect(lists(['Whisk in the sesame oil.', 'Heat the oil in a pan.'], rows)).toEqual([
      ['sesame oil'],
      ['coconut oil'],
    ]);
  });
  test('oil stays unmatched when both oils are named elsewhere', () => {
    const rows = [ing('sesame oil'), ing('coconut oil')];
    expect(
      lists(['Whisk in the sesame oil.', 'Heat the oil.', 'Add the coconut oil.'], rows)[1],
    ).toEqual([]);
  });
  test('olives goes to olives when olive oil is named elsewhere', () => {
    const rows = [ing('olive oil'), ing('Kalamata olives')];
    expect(lists(['Whisk the olive oil.', 'Fold in the olives.'], rows)).toEqual([
      ['olive oil'],
      ['Kalamata olives'],
    ]);
  });
  test('taco never goes to taco sauce, a word that is not its main noun', () => {
    expect(one('Fill the taco.', [ing('taco sauce'), ing('taco seasoning')])).toEqual([]);
  });
  test('bare pepper falls back to black pepper', () => {
    expect(one('Season with pepper.', [ing('bell pepper'), ing('black pepper')])).toEqual([
      'black pepper',
    ]);
  });
  test('two rows with the same name are both listed', () => {
    expect(
      one('Add the butter.', [ing('butter', '1 tbsp butter'), ing('butter', '2 tbsp butter')]),
    ).toEqual(['butter', 'butter']);
  });
});

describe('M7 spices and seasonings', () => {
  const catalog = [
    cat('chili powder', [], 'Spices'),
    cat('paprika', [], 'Spices'),
    cat('cumin', [], 'Spices'),
    cat('sugar', [], 'Pantry'),
  ];
  const rows = [ing('chili powder'), ing('paprika'), ing('cumin'), ing('sugar')];
  test('take every Spices ingredient no step names', () => {
    expect(lists(['Add the sugar and spices.', 'Sprinkle with the cumin.'], rows, catalog)).toEqual(
      [
        ['paprika', 'chili powder', 'sugar'].sort(
          (a, b) => rows.findIndex((r) => r.name === a) - rows.findIndex((r) => r.name === b),
        ),
        ['cumin'],
      ],
    );
  });
  test('seasonings work the same', () => {
    expect(one('Stir in the seasonings.', rows, catalog)).toEqual([
      'chili powder',
      'paprika',
      'cumin',
    ]);
  });
  test('without a catalog category there is no spice', () => {
    expect(one('Stir in the spices.', rows)).toEqual([]);
  });
});

describe('M7a shorthand', () => {
  test('mayo is mayonnaise, both ways', () => {
    expect(one('Whisk in the mayo.', [ing('mayonnaise')])).toEqual(['mayonnaise']);
    expect(one('Whisk in the mayonnaise.', [ing('mayo')])).toEqual(['mayo']);
  });
});

describe('M8 amounts show once', () => {
  const m = matchStepIngredients(
    [{ text: 'Season the chicken with salt.' }, { text: 'Add the chicken to the pan.' }],
    [ing('chicken breast'), ing('salt')],
  );
  test('at the first step that uses the ingredient', () => {
    expect(m.steps[0]!.map((r) => [r.label, r.showAmount])).toEqual([
      ['chicken breast', true],
      ['salt', true],
    ]);
    expect(m.steps[1]!.map((r) => [r.label, r.showAmount])).toEqual([['chicken breast', false]]);
  });
  test('an ingredient only a step mentions shows its amount there', () => {
    const only = matchStepIngredients(
      [{ text: 'Wash the arugula (skip the lemon if you like).' }],
      [ing('lemon')],
    );
    expect(only.steps[0]).toEqual([
      { index: 0, label: 'lemon', role: 'mention', showAmount: true },
    ]);
  });
  test('the amount waits for the first use when an earlier step only mentions it', () => {
    const later = matchStepIngredients(
      [{ text: 'While the lemon sits, heat the pan.' }, { text: 'Add the lemon.' }],
      [ing('lemon')],
    );
    expect(later.steps[0]).toEqual([]);
    expect(later.steps[1]).toEqual([{ index: 0, label: 'lemon', role: 'use', showAmount: true }]);
  });
});

describe('U1 clause by clause', () => {
  test('after once, when, while, ... the first clause only points', () => {
    const rows = [ing('chicken breast'), ing('coconut oil')];
    expect(one('Once the chicken has been removed, add more coconut oil.', rows)).toEqual([
      'coconut oil',
    ]);
    expect(one('While the chicken cooks, heat the coconut oil.', rows)).toEqual(['coconut oil']);
    expect(one('When the onion is soft, add garlic.', [ing('onion'), ing('garlic')])).toEqual([
      'garlic',
    ]);
  });
  test('a new sentence starts again', () => {
    expect(one('Rest the pan. Add the garlic.', [ing('garlic')])).toEqual(['garlic']);
    expect(one('Once it is hot. Add the garlic.', [ing('garlic')])).toEqual(['garlic']);
  });
});

describe('U2 scan back to the verb; a pointer word means points at', () => {
  test('a plain verb uses', () => {
    expect(one('Add the garlic.', [ing('garlic')])).toEqual(['garlic']);
    expect(one('Peel and mince the ginger.', [ing('ginger root')])).toEqual(['ginger root']);
  });
  test('the bowl with the shallot points at the shallot', () => {
    const rows = [ing('shallot'), ing('ground beef'), ing('salt'), ing('black pepper')];
    expect(one('To the bowl with the shallot, add ground beef, salt, and pepper.', rows)).toEqual([
      'ground beef',
      'salt',
      'black pepper',
    ]);
  });
  test('mayonnaise to the lemon juice and garlic uses only the mayonnaise', () => {
    const rows = [ing('lemon juice'), ing('garlic'), ing('mayonnaise')];
    expect(one('Add mayonnaise to the lemon juice and garlic.', rows)).toEqual(['mayonnaise']);
  });
  test('other pointers', () => {
    const onion = [ing('onion')];
    expect(one('Cook until the onion is soft.', onion)).toEqual([]);
    expect(one('Add the beef to the pan with the onions.', onion)).toEqual([]);
    expect(one('Pour the sauce over the onion.', onion)).toEqual([]);
  });
});

describe('U3 exceptions to a pointer', () => {
  test('a particle right after the verb', () => {
    expect(one('Stir in the yogurt.', [ing('yogurt')])).toEqual(['yogurt']);
    expect(one('Mix in the honey.', [ing('honey')])).toEqual(['honey']);
    expect(one('Measure out the peas.', [ing('peas')])).toEqual(['peas']);
  });
  test('with after a with-verb', () => {
    expect(one('Season with salt.', [ing('salt')])).toEqual(['salt']);
    expect(one('Coat the dish with oil.', [ing('olive oil')])).toEqual(['olive oil']);
    expect(one('Top with cheese.', [ing('cheese')])).toEqual(['cheese']);
  });
  test('with after another verb still points', () => {
    expect(one('Mix the beef with the sauce.', [ing('ketchup'), ing('beef')])).toEqual(['beef']);
  });
  test('along with and together with read as and', () => {
    const rows = [ing('chicken'), ing('olive oil'), ing('Worcestershire sauce'), ing('paprika')];
    expect(
      one('Place chicken in a bowl along with oil, Worcestershire, and paprika.', rows),
    ).toEqual(['chicken', 'olive oil', 'Worcestershire sauce', 'paprika']);
    expect(
      one('Place the beef in a bowl together with garlic.', [ing('garlic'), ing('beef')]),
    ).toEqual(['garlic', 'beef']);
  });
  test('of after an amount or a part word is a part, not a pointer', () => {
    expect(one('Add ½ of the cilantro.', [ing('cilantro')])).toEqual(['cilantro']);
    expect(one('Sprinkle on 1 cup of cheddar.', [ing('cheddar')])).toEqual(['cheddar']);
    expect(one('Chop the ends of the celery.', [ing('celery')])).toEqual(['celery']);
    expect(one('Coat the pan with a thin layer of oil.', [ing('oil')])).toEqual(['oil']);
  });
  test('other of phrases point', () => {
    expect(one('Add it to the bowl of the onions.', [ing('onion')])).toEqual([]);
  });
});

describe('U4 bracketed asides', () => {
  test('a name inside brackets only points', () => {
    const rows = [ing('arugula'), ing('lemon')];
    expect(one('Wash the lemon. (Skip the arugula if it came pre-washed.)', rows)).toEqual([
      'lemon',
    ]);
  });
  test('a bracket is skipped when scanning back', () => {
    expect(
      one('Add the onion (to the pan if you like) and garlic.', [ing('onion'), ing('garlic')]),
    ).toEqual(['onion', 'garlic']);
  });
  test('the rest of a name is not used after a bracket aside', () => {
    expect(
      one('Stir the dip (save the rest for the beans), garlic.', [ing('beans'), ing('garlic')]),
    ).toEqual(['garlic']);
  });
});

describe('U5 verbs are commands', () => {
  test('-ed forms never count as the verb', () => {
    // "shredded" is not a verb, so "to the shredded chicken and cheese" still points.
    expect(one('Add the sauce to the shredded chicken and cheese.', [ing('cheese')])).toEqual([]);
    expect(one('Add the sauce to the toasted buns and garlic.', [ing('garlic')])).toEqual([]);
  });
  test('-ing counts after by, and, then, a comma or a bracket', () => {
    expect(
      one('In a bowl, prepare the dip by whisking together the garlic.', [ing('garlic')]),
    ).toEqual(['garlic']);
    expect(one('Simmer, stirring in the cream.', [ing('cream')])).toEqual(['cream']);
  });
  test('-ing as a describer is not a verb', () => {
    // "baking dish" is not a command, so "to the baking dish with the cheese" still points.
    expect(one('Move to the baking dish with the cheese.', [ing('cheese')])).toEqual([]);
  });
});

describe('U6 verbs that are also nouns', () => {
  test('lemon juice is a noun', () => {
    expect(one('Whisk the sauce into the lemon juice and garlic.', [ing('garlic')])).toEqual([]);
  });
  test('juice at the start of a clause is a verb', () => {
    expect(one('Juice the lemon.', [ing('lemon')])).toEqual(['lemon']);
    expect(one('Pour in the sauce, then juice the lemon over it.', [ing('lemon')])).toEqual([
      'lemon',
    ]);
  });
  test('thinly slice and small dice are verbs', () => {
    expect(one('Thinly slice the onion into the pan.', [ing('onion')])).toEqual(['onion']);
    expect(one('Place in a bowl, small dice the onion.', [ing('onion')])).toEqual(['onion']);
  });
  test('over top and medium heat are not verbs', () => {
    expect(one('Spoon the sauce over top of the beans.', [ing('beans')])).toEqual([]);
    expect(one('Heat the pan over medium heat with the butter.', [ing('butter')])).toEqual([]);
  });
});

describe('review fixes', () => {
  test('bring is a verb, so the scan stops there', () => {
    // Without bring as a verb the scan would run on to "in" and call the stock a pointer.
    expect(
      one('Pour the water in the pot, bring the stock to a boil.', [ing('stock'), ing('water')]),
    ).toEqual(['stock', 'water']);
  });
  test('a period after a unit abbreviation does not end the sentence', () => {
    // "with" is a pointer for mix, in the same sentence as "1 Tbsp. mayo".
    expect(one('Mix the dip with 1 Tbsp. mayo.', [ing('mayonnaise')])).toEqual([]);
    expect(one('Add 1 Tbsp. mayo.', [ing('mayonnaise')])).toEqual(['mayonnaise']);
  });
});

describe('U7 and U8', () => {
  test('U7: no verb and no pointer counts as used', () => {
    expect(one('Garlic, minced.', [ing('garlic')])).toEqual(['garlic']);
  });
  test('U8: used and pointed at in one step counts as used', () => {
    expect(one('Add the garlic to the pan with the garlic.', [ing('garlic')])).toEqual(['garlic']);
  });
});

describe('D3 first use', () => {
  test('a later step that only points at it does not list it', () => {
    expect(lists(['Add the onion.', 'Cook until the onion is soft.'], [ing('onion')])).toEqual([
      ['onion'],
      [],
    ]);
  });
});

describe('D4 remaining ingredients', () => {
  const rows = [ing('spaghetti'), ing('cheddar'), ing('soup'), ing('green pepper'), ing('salt')];
  test('every ingredient no earlier step has used', () => {
    const m = matchStepIngredients(
      [
        { text: 'Cook the spaghetti.' },
        { text: 'Drain, then combine with remaining ingredients except the cheddar.' },
        { text: 'Top with cheddar.' },
      ],
      rows,
    );
    expect(m.steps[1]!.map((r) => r.label)).toEqual(['cheddar', 'soup', 'green pepper', 'salt']);
    expect(m.steps[1]!.every((r) => r.showAmount)).toBe(true);
    expect(m.steps[2]!.map((r) => [r.label, r.showAmount])).toEqual([['cheddar', false]]);
    expect(m.alsoNeeded).toEqual([]);
  });
  test.each([
    'Stir in the rest of the ingredients.',
    'Add all the ingredients.',
    'Mix in everything else.',
  ])('%s', (text) => {
    expect(one(text, rows)).toHaveLength(5);
  });
});

describe('D5 also needed', () => {
  test('an ingredient no step uses or mentions', () => {
    const m = matchStepIngredients(
      [{ text: 'Boil the pasta.' }, { text: 'Drain.' }],
      [ing('pasta'), ing('nutmeg', '¼ tsp nutmeg')],
    );
    expect(m.alsoNeeded).toEqual([{ index: 1, label: 'nutmeg' }]);
  });
  test('nothing is left over when every ingredient is used', () => {
    expect(matchStepIngredients([{ text: 'Boil the pasta.' }], [ing('pasta')]).alsoNeeded).toEqual(
      [],
    );
  });
  test('a recipe with no steps lists nothing', () => {
    expect(matchStepIngredients([], [ing('pasta')])).toEqual({ steps: [], alsoNeeded: [] });
  });
  test('a step that uses nothing lists nothing', () => {
    expect(one('Preheat the oven to 400°F.', [ing('pasta')])).toEqual([]);
  });
});

describe('D8 names as the card wrote them', () => {
  test('the label is the raw_text name, without amount, unit or prep', () => {
    expect(cardName(ing('red pepper flake', 'crushed red pepper'))).toBe('crushed red pepper');
    expect(cardName(ing('chicken breast', '1 ½ lb chicken breasts, boneless skinless'))).toBe(
      'chicken breasts',
    );
    expect(cardName(ing('ginger root', '2 (1 inch) pieces ginger root'))).toBe('ginger root');
    expect(cardName(ing('garlic', '2 cloves garlic'))).toBe('garlic');
  });
  test('without raw_text the stored name is the label', () => {
    expect(cardName(ing('garlic', null))).toBe('garlic');
  });
  test('a line the parser splits in two keeps the name that matches', () => {
    expect(cardName(ing('black pepper', '¼ tsp each sea salt and black pepper'))).toBe(
      'black pepper',
    );
  });
});

describe('a short recipe, end to end', () => {
  const rows = [
    ing('carrot', '4 medium carrots'),
    ing('chicken breast', '1 ½ lb chicken breasts, boneless skinless'),
    ing('garlic', '2 cloves garlic'),
    ing('ginger root', '2 (1 inch) pieces ginger root'),
    ing('lime', '1 lime'),
    ing('red pepper flake', 'crushed red pepper'),
    ing('natural peanut butter', '4 tbsp natural peanut butter'),
    ing('salt', 'salt'),
    ing('black pepper', 'black pepper'),
    ing('soy sauce', '2 tbsp soy sauce'),
    ing('coconut oil', 'coconut oil'),
  ];
  const steps = [
    'Whisk together the garlic, ginger, peanut butter, soy sauce, lime juice, and crushed red pepper.',
    'Peel the carrots into noodles.',
    'Preheat a skillet over medium heat.',
    'Cut the chicken in half. Season with salt and pepper.',
    'Add coconut oil to the skillet. Add the chicken and cook until golden.',
    'Once the chicken has been removed, add more coconut oil. Then add the carrots.',
  ];
  const m = matchStepIngredients(
    steps.map((text) => ({ text })),
    rows,
  );
  test('lists in card order, amounts once', () => {
    expect(m.steps[0]!.map((r) => r.label)).toEqual([
      'garlic',
      'ginger root',
      'lime',
      'crushed red pepper',
      'natural peanut butter',
      'soy sauce',
    ]);
    expect(m.steps[3]!.map((r) => r.label)).toEqual(['chicken breasts', 'salt', 'black pepper']);
    expect(m.steps[4]!.map((r) => [r.label, r.showAmount])).toEqual([
      ['chicken breasts', false],
      ['coconut oil', true],
    ]);
  });
  test('the chicken is not listed after it was removed', () => {
    expect(m.steps[5]!.map((r) => r.label)).toEqual(['medium carrots', 'coconut oil']);
  });
  test('a step with no ingredient lists nothing', () => {
    expect(m.steps[2]).toEqual([]);
  });
});

// #85: common synonyms and spellings, with no setup.
describe('#85 synonyms and spellings', () => {
  const table = [
    ['green onion', 'scallion', 'spring onion'],
    ['cilantro', 'coriander', 'coriander leaves'],
    ['chickpea', 'garbanzo', 'garbanzo bean'],
    ['bell pepper', 'capsicum', 'sweet pepper'],
    ['zucchini', 'courgette'],
    ['eggplant', 'aubergine'],
    ['powdered sugar', "confectioners' sugar", 'icing sugar'],
    ['arugula', 'rocket'],
    ['heavy cream', 'double cream', 'whipping cream'],
    ['shrimp', 'prawn'],
  ];
  // Every name in a row stands for every other, in both directions.
  const pairs = table.flatMap((row) =>
    row.flatMap((a) => row.filter((b) => b !== a).map((b) => [a, b] as const)),
  );
  test.each(pairs)('ingredient %s, step says %s', (name, said) => {
    expect(one(`Stir in the ${said}.`, [ing(name)])).toEqual([name]);
  });
  test('plural names too', () => {
    expect(one('Slice the scallions.', [ing('green onion', '2 green onions')])).toEqual([
      'green onions',
    ]);
    expect(one('Chop the cilantro.', [ing('coriander', '1 bunch coriander')])).toEqual([
      'coriander',
    ]);
    expect(one('Add the coriander.', [ing('cilantro')])).toEqual(['cilantro']);
  });
  test('a synonym inside a longer name', () => {
    expect(one('Dice the red capsicum.', [ing('red bell pepper')])).toEqual(['red bell pepper']);
  });

  test.each([
    ['chili', 'chile'],
    ['chile', 'chilli'],
    ['chilli', 'chili'],
    ['chilies', 'chillies'],
    ['yogurt', 'yoghurt'],
    ['yoghurt', 'yogurt'],
  ])('spelling: %s and %s', (name, said) => {
    expect(one(`Add the ${said}.`, [ing(name)])).toEqual([name]);
  });
  test('the issue examples', () => {
    expect(one('Stir in the yogurt.', [ing('yoghurt', '2 tbsp yoghurt')])).toEqual(['yoghurt']);
    expect(one('Seed the jalapeno.', [ing('jalapeño', '1 jalapeño')])).toEqual(['jalapeño']);
  });

  test.each([
    ['jalapeño', 'jalapeno'],
    ['jalapeno', 'jalapeño'],
    ['purée', 'puree'],
    ['puree', 'purée'],
    ['sauté mushroom', 'saute mushrooms'],
    ['piña', 'pina'],
  ])('accents fold: %s and %s', (name, said) => {
    expect(one(`Add the ${said}.`, [ing(name)])).toEqual([name]);
  });

  test('an exact name beats a synonym of another ingredient', () => {
    const rows = [ing('bell pepper'), ing('sweet pepper')];
    expect(one('Dice the sweet pepper.', rows)).toEqual(['sweet pepper']);
    expect(one('Dice the bell pepper.', rows)).toEqual(['bell pepper']);
  });
});

// #116: with the prep parsed off the name, "into" no longer stands for the carrots.
describe('#116: prep after the name is not part of what a step matches', () => {
  test('the carrots are not in "Shred it into bite-sized pieces"', () => {
    const rows = parseIngredients(
      [
        '2 carrots sliced into halfmoons',
        '1 lb. chicken breasts boneless & skinless',
        '2 large eggs',
      ].join('\n'),
    ).map((r) => ({ name: r.name, raw_text: r.raw_text }));
    expect(
      lists(
        [
          'Transfer the chicken to a cutting board. Shred it into bite-sized pieces using two forks.',
          'Slowly ladle 1 cup of the hot broth into the egg mixture while whisking constantly.',
          'Add the carrots.',
        ],
        rows,
      ).map((labels) => labels.some((l) => l.includes('carrot'))),
    ).toEqual([false, false, true]);
  });
});
