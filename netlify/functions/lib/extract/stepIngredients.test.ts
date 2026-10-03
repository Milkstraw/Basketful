// @vitest-environment node
// #74: the step ingredient lists for every saved page in __fixtures__, as the
// import would store them (extracted, then parsed). The snapshot was read line
// by line when it was written; a changed list is a change to review, not to
// accept blindly. [Brackets] mark the step that carries the amount.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseIngredients } from '@/lib/ingredients/parse';
import { matchStepIngredients } from '@/lib/ingredients/stepMatch';
import { extractRecipes } from './index';

const dir = resolve('netlify/functions/lib/extract/__fixtures__');

describe('step ingredients per fixture', () => {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.html'))) {
    test(file, () => {
      const [recipe] = extractRecipes(
        readFileSync(resolve(dir, file), 'utf8'),
        'https://example.com/',
      );
      const rows = parseIngredients(recipe!.ingredients);
      const m = matchStepIngredients(recipe!.instructions, rows);
      expect({
        steps: m.steps.map((items, i) => ({
          step: recipe!.instructions[i]!.text.slice(0, 70),
          lists: items.map(
            (x) =>
              `${x.showAmount ? `[${x.label}]` : x.label}${x.role === 'mention' ? ' (mentioned)' : ''}`,
          ),
        })),
        alsoNeeded: m.alsoNeeded.map((x) => x.label),
      }).toMatchSnapshot();
    });
  }
});

// The acceptance criteria of #74, on the real Mealime page they were written from.
test('mealime: the Thai salad criteria', () => {
  const [recipe] = extractRecipes(
    readFileSync(resolve(dir, 'mealime.html'), 'utf8'),
    'https://example.com/',
  );
  const m = matchStepIngredients(recipe!.instructions, parseIngredients(recipe!.ingredients));
  const labels = (step: number) => m.steps[step - 1]!.map((x) => x.label);
  expect(labels(1)).toEqual([
    'garlic',
    'ginger root',
    'lime',
    'crushed red pepper',
    'natural peanut butter',
    'soy sauce',
  ]);
  expect(labels(4)).toEqual(['chicken breasts', 'black pepper', 'salt']);
  expect(m.steps[3]![0]).toMatchObject({ label: 'chicken breasts', showAmount: true });
  expect(m.steps[4]![0]).toMatchObject({ label: 'chicken breasts', showAmount: false });
  expect(labels(6)).not.toContain('chicken breasts');
  expect(m.alsoNeeded).toEqual([]);
});
