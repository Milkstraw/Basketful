// #90: the export report. The sample export is written for these tests; none of
// it is household data.
import { describe, expect, test } from 'vitest';
import { buildExportReport, compareReports, type ExportRows } from './exportReport';

const recipe = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  household_id: 'h1',
  is_archived: false,
  created_at: '2026-09-01T00:00:00Z',
  ...extra,
});
const version = (recipeId: string, title: string, steps: string[], extra = {}) => ({
  id: `${recipeId}-v`,
  recipe_id: recipeId,
  kind: 'original',
  scope: 'household',
  scope_user_id: null,
  title,
  instructions: steps.map((text) => ({ text })),
  ...extra,
});
const line = (
  recipeId: string,
  position: number,
  raw: string,
  name: string,
  quantity: number | null = null,
  unit: string | null = null,
) => ({
  version_id: `${recipeId}-v`,
  position,
  raw_text: raw,
  name,
  quantity,
  unit,
});

function sample(): ExportRows {
  return {
    exported_at: '2026-10-01T12:00:00Z',
    recipes: [
      recipe('r1'),
      recipe('r2', { created_at: '2026-09-20T00:00:00Z' }),
      recipe('r3'),
      recipe('gone', { is_archived: true }),
      recipe('curated', { household_id: null }),
    ],
    recipe_versions: [
      version('r1', 'Garlic chicken', [
        'Whisk the garlic and soy sauce.',
        'Add the chicken. Season with salt.',
      ]),
      version('r2', 'Old tacos', ['Brown the beef.']),
      version('r3', 'Pizza', []),
      version('gone', 'Archived', ['Boil.']),
      version('curated', 'Curated', ['Boil.']),
    ],
    recipe_ingredients: [
      line('r1', 0, '2 cloves garlic', 'garlic', 2, 'clove'),
      line('r1', 1, '4 tbsp soy sauce', 'soy sauce', 4, 'tbsp'),
      line('r1', 2, '1 ½ lb chicken breasts', 'chicken breast', 1.5, 'lb'),
      line('r1', 3, 'salt', 'salt'),
      line('r1', 4, '1 medium carrot', 'medium carrot', 1),
      line('r2', 0, '1 lb beef', 'beef', 1, 'lb'),
      line('r2', 1, '2 tomatoes (, chopped)', 'tomatoes (', 2),
      line('r2', 2, '1 cup sour cream', 'sour cream', 1, 'cup'),
      line('r3', 0, '1 cup flour', 'flour', 1, 'cup'),
      line('r3', 1, '1 tsp salt', 'salt', 1, 'tsp'),
    ],
    ingredient_catalog: [],
  };
}
const report = (file = sample(), before?: string) =>
  buildExportReport(file, { name: 'export.zip', before });

describe('buildExportReport', () => {
  test('counts the active recipes, and leaves archived and curated ones out', () => {
    const text = report();
    expect(text).toContain('- Recipes: 3, of 5 in the export');
    expect(text).not.toContain('### Archived');
    expect(text).not.toContain('### Curated');
  });

  test('totals', () => {
    const text = report();
    expect(text).toContain('- Ingredients: 10');
    // garlic, soy sauce, chicken, salt (carrot is not in any step); beef (tomatoes
    // and sour cream are not); nothing in Pizza, which has no steps.
    expect(text).toContain('- Ingredients under a step: 5 of 10');
    expect(text).toContain('- Also needed: 3 (and 2 in recipes with no steps)');
    expect(text).toContain('- Steps with no list: 0 of 3');
    expect(text).toContain('- Recipes with no steps: Pizza');
  });

  test('each step lists its ingredients, with the amount at the first use', () => {
    const text = report();
    expect(text).toContain(
      '1. Whisk the garlic and soy sauce. → [2 cloves garlic] · [4 tbsp soy sauce]',
    );
    expect(text).toContain(
      '2. Add the chicken. Season with salt. → [1 ½ lb chicken breasts] · [salt]',
    );
    expect(text).toContain('Also needed: medium carrot');
  });

  test('Recipes to check and broken names', () => {
    const text = report();
    expect(text).toContain('## Recipes to check\n\n- Old tacos: 2 not in any step, 1 broken name');
    expect(text).toContain('- Old tacos: `tomatoes (`');
  });

  test('names with size words', () => {
    expect(report()).toContain('- Garlic chicken: `medium carrot` (medium)');
  });

  test('what the parser reads differently now than what was stored', () => {
    const text = report();
    expect(text).toContain(
      '- Old tacos: `2 tomatoes (, chopped)` was stored as 2 `tomatoes (`, now 2 `tomato`',
    );
    // Names that agree are not listed.
    expect(text).not.toContain('`2 cloves garlic` was stored');
  });

  test('--before leaves out recipes created on or after the date', () => {
    const text = report(sample(), '2026-09-10');
    expect(text).toContain('- Recipes: 2 (created before 2026-09-10), of 5 in the export');
    expect(text).not.toContain('### Old tacos');
  });

  test('a recipe whose steps use everything leaves Recipes to check empty', () => {
    const file = sample();
    file.recipes = [recipe('r1')];
    file.recipe_ingredients = file.recipe_ingredients.filter(
      (i) => i.version_id === 'r1-v' && i.name !== 'medium carrot',
    );
    expect(report(file)).toContain('## Recipes to check\n\nNothing to check.');
  });

  test('the same export gives the same report', () => {
    expect(report()).toBe(report());
  });
});

describe('compareReports', () => {
  test('prints nothing for two identical reports', () => {
    expect(compareReports(report(), report())).toEqual([]);
  });

  test('prints only the lines that changed, under the recipe they sit in', () => {
    const changed = sample();
    changed.recipe_versions[0] = version('r1', 'Garlic chicken', [
      'Whisk the garlic and soy sauce.',
      'Add the chicken. Season with salt and the carrot.',
    ]);
    const diff = compareReports(report(), report(changed));
    expect(diff).toEqual(
      expect.arrayContaining([
        'Garlic chicken:',
        '  + 2. Add the chicken. Season with salt and the carrot. → [1 ½ lb chicken breasts] · [salt] · [1 medium carrot]',
        '  - 2. Add the chicken. Season with salt. → [1 ½ lb chicken breasts] · [salt]',
      ]),
    );
    // Nothing from the recipes that did not change.
    expect(diff.join('\n')).not.toContain('Old tacos');
    expect(diff.join('\n')).not.toContain('Pizza');
  });

  test('a changed total shows under Totals', () => {
    const changed = sample();
    changed.recipe_ingredients.push(line('r2', 3, 'a pinch of nutmeg', 'nutmeg'));
    const diff = compareReports(report(), report(changed));
    expect(diff).toContain('Totals:');
    expect(diff).toContain('  + - Ingredients: 11');
    expect(diff).toContain('  - - Ingredients: 10');
  });
});
