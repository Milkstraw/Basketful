import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { detectTags, reconcileTags, type TagDef, type TagInput } from './detect';

// The real global vocabulary from the seed migration, so a synonym typo in the
// SQL fails a test here. ids are the slugs for readability.
function seedVocabulary(): TagDef[] {
  const sql = readFileSync(resolve('supabase/migrations/0004_seed.sql'), 'utf8');
  const row = /\('(cuisine|dish_type|protein|diet)', '([^']+)', '([^']+)', '\{(.*?)\}'\)/g;
  return [...sql.matchAll(row)].map(([, family, slug, label, synonyms]) => ({
    id: slug!,
    family: family as TagDef['family'],
    slug: slug!,
    label: label!,
    synonyms: synonyms
      ? [...synonyms.matchAll(/"((?:[^"]|'')*)"/g)].map((m) => m[1]!.replace("''", "'"))
      : [],
  }));
}
const vocabulary = seedVocabulary();

function detect(input: Partial<TagInput>) {
  return detectTags({ title: '', ingredientNames: [], ...input }, vocabulary);
}

test('the seed vocabulary parsed', () => {
  expect(vocabulary).toHaveLength(46);
  expect(vocabulary.find((t) => t.slug === 'middle-eastern')?.synonyms).toContain("za'atar");
});

// Spec section 10, features/tagging/detect.ts.
describe('spec section 10', () => {
  test('title "Grilled Chicken Tacos" -> Grill, Mexican, Chicken', () => {
    const tags = detect({ title: 'Grilled Chicken Tacos' });
    expect(tags).toEqual(expect.arrayContaining(['grill', 'mexican', 'chicken']));
    expect(tags).not.toContain('vegan');
  });

  test('ground beef, cheddar, flour tortilla -> Beef, not dairy-free, not gluten-free', () => {
    const tags = detect({ ingredientNames: ['ground beef', 'cheddar', 'flour tortilla'] });
    expect(tags).toContain('beef');
    expect(tags).not.toContain('dairy-free');
    expect(tags).not.toContain('gluten-free');
    expect(tags).not.toContain('vegetarian');
  });

  test('chickpeas, olive oil, lemon -> Vegetarian, Vegan, Dairy-free, Gluten-free, Nut-free', () => {
    const tags = detect({ ingredientNames: ['chickpeas', 'olive oil', 'lemon'] });
    expect(tags).toEqual(
      expect.arrayContaining(['vegetarian', 'vegan', 'dairy-free', 'gluten-free', 'nut-free']),
    );
  });

  test('queso fresco counts as dairy', () => {
    expect(detect({ ingredientNames: ['queso fresco', 'black beans'] })).not.toContain(
      'dairy-free',
    );
  });

  test('a suppressed tag is not re-added and a user tag survives re-detect', () => {
    const detected = ['mexican', 'tacos'];
    const result = reconcileTags(
      [
        { tag_id: 'mexican', source: 'auto', is_suppressed: true },
        { tag_id: 'weeknight', source: 'user', is_suppressed: false },
        { tag_id: 'soup', source: 'auto', is_suppressed: false },
      ],
      detected,
    );
    expect(result).toEqual({ insert: ['tacos'], delete: ['soup'] });
  });

  test('schema.org suitableForDiet GlutenFreeDiet -> Gluten-free', () => {
    expect(detect({ suitableForDiet: ['https://schema.org/GlutenFreeDiet'] })).toContain(
      'gluten-free',
    );
    expect(detect({ suitableForDiet: ['LowLactoseDiet'] })).not.toContain('dairy-free');
  });
});

// Spec 4.2: "each family has a test".
describe('cuisine', () => {
  test.each([
    ['Classic Meatloaf', 'american'],
    ['Buttermilk Biscuits and Gravy', 'southern'],
    ['Shrimp Étouffée', 'cajun'],
    ['Smoked Brisket', 'bbq'],
    ['Chicken Enchiladas', 'mexican'],
    ['Weeknight Bolognese', 'italian'],
    ['Lamb Gyros with Tzatziki', 'mediterranean'],
    ['Kung Pao Chicken', 'chinese'],
    ['Chicken Katsu', 'japanese'],
    ['Pad Thai', 'thai'],
    ['Beef Bulgogi', 'korean'],
    ['Pork Banh Mi', 'vietnamese'],
    ['Chicken Tikka Masala', 'indian'],
    ['Shakshuka', 'middle-eastern'],
  ])('%s -> %s', (title, slug) => {
    expect(detect({ title })).toContain(slug);
  });

  test('cuisines are not exclusive: Korean BBQ tacos', () => {
    expect(detect({ title: 'Korean BBQ Tacos' })).toEqual(
      expect.arrayContaining(['bbq', 'korean', 'mexican', 'tacos', 'grill']),
    );
  });

  test('curry is Indian unless a Thai term also hits', () => {
    expect(detect({ title: 'Chickpea Curry' })).toContain('indian');
    const thai = detect({ title: 'Green Curry with Chicken' });
    expect(thai).toContain('thai');
    expect(thai).not.toContain('indian');
  });

  test('matches whole words only', () => {
    expect(detect({ title: 'Grandma’s Pieces' })).not.toContain('dessert'); // not "pie"
    expect(detect({ title: 'Hashbrown-Free Supper' })).not.toContain('breakfast'); // not "hash"
    expect(detect({ title: 'Subtle Lemon Rice' })).not.toContain('sandwich');
  });
});

describe('dish type', () => {
  test.each([
    ['Smash Burgers', 'burger'],
    ['Fish Tacos', 'tacos'],
    ['Margherita Pizza', 'pizza'],
    ['Chicken Skewers', 'grill'],
    ['Clam Chowder', 'soup'],
    ['Crunchy Slaw', 'salad'],
    ['Baked Rigatoni', 'pasta'],
    ['Philly Cheesesteak Sandwich', 'sandwich'],
    ['Salmon Poke Bowl', 'bowl'],
    ['Sheet-Pan Chicken Fajitas', 'sheet-pan'],
    ['Green Bean Casserole', 'casserole'],
    ['Beef Stir-Fry', 'stir-fry'],
    ['Crockpot Chili', 'slow-cooker'],
    ['Instant Pot Short Ribs', 'instant-pot'],
    ['Buttermilk Pancakes', 'breakfast'],
    ['Chocolate Chip Cookies', 'dessert'],
    ['Garlic Mashed Potatoes', 'side'],
    ['Seven Layer Dip', 'snack'],
  ])('%s -> %s', (title, slug) => {
    expect(detect({ title })).toContain(slug);
  });

  test('a synonym can point at two tags: pho is Vietnamese and Soup', () => {
    expect(detect({ title: 'Beef Pho' })).toEqual(expect.arrayContaining(['vietnamese', 'soup']));
  });

  test('keywords from an import are searched like the title', () => {
    expect(
      detect({ title: 'Weeknight Dinner', keywords: ['easy', 'enchilada casserole'] }),
    ).toEqual(expect.arrayContaining(['mexican', 'casserole']));
  });
});

describe('protein', () => {
  test.each([
    [['sirloin steak'], 'beef'],
    [['boneless skinless chicken thighs'], 'chicken'],
    [['thick-cut bacon'], 'pork'],
    [['shrimp'], 'seafood'],
    [['ground turkey'], 'turkey'],
    [['lamb shoulder'], 'lamb'],
  ])('%s -> %s', (ingredientNames, slug) => {
    expect(detect({ ingredientNames })).toContain(slug);
  });

  test('multiple proteins give multiple tags', () => {
    expect(detect({ ingredientNames: ['chicken breast', 'andouille sausage'] })).toEqual(
      expect.arrayContaining(['chicken', 'pork']),
    );
  });

  test('broth is not a protein tag but is not vegetarian either', () => {
    const tags = detect({ ingredientNames: ['chicken broth', 'carrot', 'celery'] });
    expect(tags).not.toContain('chicken');
    expect(tags).not.toContain('vegetarian');
  });

  test('fish sauce is not seafood but is not vegetarian', () => {
    const tags = detect({ ingredientNames: ['fish sauce', 'rice noodle', 'lime'] });
    expect(tags).not.toContain('seafood');
    expect(tags).not.toContain('vegetarian');
  });

  test('Vegetarian only when no protein hits, including in the title', () => {
    expect(detect({ title: 'Chicken Salad', ingredientNames: ['mayo', 'celery'] })).not.toContain(
      'vegetarian',
    );
  });
});

describe('diet', () => {
  test('no ingredients means no absence-derived diet tags', () => {
    const tags = detect({ title: 'Mystery Dish' });
    expect(tags).not.toContain('vegan');
    expect(tags).not.toContain('gluten-free');
  });

  test('dairy exclusions: coconut milk and peanut butter are not dairy', () => {
    expect(detect({ ingredientNames: ['coconut milk', 'curry paste'] })).toContain('dairy-free');
    const tags = detect({ ingredientNames: ['peanut butter', 'banana'] });
    expect(tags).toContain('dairy-free');
    expect(tags).not.toContain('nut-free');
  });

  test('gluten exclusions: almond flour and rice noodles are gluten-free', () => {
    expect(detect({ ingredientNames: ['almond flour', 'sugar'] })).toContain('gluten-free');
    expect(detect({ ingredientNames: ['rice noodles', 'tofu'] })).toContain('gluten-free');
    expect(detect({ ingredientNames: ['soy sauce', 'tofu'] })).not.toContain('gluten-free');
  });

  test('vegan needs vegetarian, dairy-free, and no egg or honey', () => {
    expect(detect({ ingredientNames: ['oats', 'honey'] })).not.toContain('vegan');
    expect(detect({ ingredientNames: ['egg', 'spinach'] })).not.toContain('vegan');
    expect(detect({ ingredientNames: ['eggplant', 'tomato'] })).toContain('vegan');
  });

  test('nut-free ignores nutmeg and butternut squash', () => {
    expect(detect({ ingredientNames: ['butternut squash', 'nutmeg'] })).toContain('nut-free');
    expect(detect({ ingredientNames: ['walnuts', 'kale'] })).not.toContain('nut-free');
  });

  test('structured keywords match diet labels and synonyms exactly', () => {
    expect(detect({ keywords: ['Low-carb'] })).toContain('low-carb');
    expect(detect({ recipeCuisine: ['Mexican'], recipeCategory: ['Dinner'] })).toContain('mexican');
  });
});
