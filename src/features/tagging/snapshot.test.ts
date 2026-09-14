import { expect, test } from 'vitest';
import { structuredFromSnapshot } from './snapshot';

test('reads schema.org tag fields in every shape sites use', () => {
  expect(
    structuredFromSnapshot({
      '@type': 'Recipe',
      keywords: 'tacos, weeknight; grill',
      recipeCuisine: ['Mexican'],
      recipeCategory: [{ '@type': 'Thing', name: 'Dinner' }, 'Main'],
      suitableForDiet: 'https://schema.org/GlutenFreeDiet',
    }),
  ).toEqual({
    keywords: ['tacos', 'weeknight', 'grill'],
    recipeCuisine: ['Mexican'],
    recipeCategory: ['Dinner', 'Main'],
    suitableForDiet: ['https://schema.org/GlutenFreeDiet'],
  });
});

test('a manual recipe, or a heuristic snapshot, has no structured fields', () => {
  expect(structuredFromSnapshot(null)).toEqual({});
  expect(structuredFromSnapshot({ ingredientGroups: [] })).toEqual({
    keywords: [],
    recipeCuisine: [],
    recipeCategory: [],
    suitableForDiet: [],
  });
});
