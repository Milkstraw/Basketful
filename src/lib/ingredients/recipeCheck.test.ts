// #84: the thresholds and the broken-name patterns.
import { describe, expect, test } from 'vitest';
import { checkNote, checkRecipe, hasBrokenName, needsCheck } from './recipeCheck';

const ing = (name: string) => ({ name, raw_text: name });

describe('hasBrokenName', () => {
  test.each([
    'tomatoes (',
    'onion (',
    'crispy taco shells or soft tortillas of choice )',
    '/ 1 lb beef (',
    '/ 65ml water',
    'each garlic powder',
    'Each cumin powder',
    'other: coriander/cilantro (',
    'Other: jalapeño',
    'to 1/4 tsp. cayenne pepper',
    'to ½ cup sugar',
  ])('%s looks broken', (name) => {
    expect(hasBrokenName(name)).toBe(true);
  });

  test.each([
    'tomatoes',
    'tomatoes (diced)',
    'almond meal/flour',
    'cream of mushroom soup',
    'each', // not followed by a word
    'eachwhere',
    'to taste',
    'toasted sesame oil',
    'other',
    'butter (Boston) lettuce',
  ])('%s does not', (name) => {
    expect(hasBrokenName(name)).toBe(false);
  });
});

describe('the note', () => {
  const steps = [{ text: 'Boil the pasta.' }, { text: 'Serve.' }];

  test('two or more unmatched ingredients are named', () => {
    const c = checkRecipe(steps, [ing('pasta'), ing('nutmeg'), ing('sour cream')]);
    expect(c.unmatched).toEqual(['nutmeg', 'sour cream']);
    expect(needsCheck(c)).toBe(true);
    expect(checkNote(c)).toEqual([
      "2 ingredients aren't in any step: nutmeg, sour cream. Check their names before saving.",
    ]);
  });

  test('one unmatched ingredient, or none, says nothing', () => {
    const one = checkRecipe(steps, [ing('pasta'), ing('salt')]);
    expect(one.unmatched).toEqual(['salt']);
    expect(needsCheck(one)).toBe(false);
    expect(checkNote(one)).toEqual([]);
    expect(checkNote(checkRecipe(steps, [ing('pasta')]))).toEqual([]);
  });

  test('a broken name is named whatever the count', () => {
    const c = checkRecipe(steps, [ing('pasta'), ing('each garlic powder')]);
    expect(c.broken).toEqual(['each garlic powder']);
    expect(needsCheck(c)).toBe(true);
    // The one unmatched name is not enough for the other sentence.
    expect(checkNote(c)).toEqual(['Looks broken: each garlic powder. Fix the name before saving.']);
  });

  test('both sentences, in the issue example', () => {
    const c = checkRecipe(
      [{ text: 'Brown the beef.' }],
      [ing('beef'), ing('tomatoes ('), ing('each garlic powder'), ing('sour cream')],
    );
    expect(checkNote(c)).toEqual([
      "3 ingredients aren't in any step: tomatoes (, each garlic powder, sour cream. Check their names before saving.",
      'Looks broken: tomatoes (, each garlic powder. Fix the name before saving.',
    ]);
  });

  test('a recipe with no steps has nothing unmatched, but broken names are still flagged', () => {
    const c = checkRecipe([], [ing('flour'), ing('sugar'), ing('eggs ('), ing('milk')]);
    expect(c.unmatched).toEqual([]);
    expect(checkNote(c)).toEqual(['Looks broken: eggs (. Fix the name before saving.']);
    expect(needsCheck(checkRecipe([], [ing('flour'), ing('sugar')]))).toBe(false);
  });

  test('the note follows an edited name', () => {
    const steps2 = [
      { text: 'Add the tomatoes and the sour cream to the pan.' },
      { text: 'Serve.' },
    ];
    const before = checkRecipe(steps2, [
      ing('tomatoes ('),
      ing('sour cream'),
      ing('chives'),
      ing('dill'),
    ]);
    expect(before.unmatched).toEqual(['chives', 'dill']);
    expect(before.broken).toEqual(['tomatoes (']);
    const after = checkRecipe(steps2, [
      ing('tomatoes'),
      ing('sour cream'),
      ing('chives'),
      ing('dill'),
    ]);
    expect(after.broken).toEqual([]);
  });
});
