// #84: which saved recipes the Settings list names. The sample recipes are
// written for these tests; none of them is household data.
import { describe, expect, test } from 'vitest';
import { recipesToCheck, type RecipeWithVersions } from './recipesToCheck';

const names = (...n: string[]) => n.map((name, position) => ({ position, name, raw_text: name }));
const version = (
  over: Partial<RecipeWithVersions['versions'][number]> & { steps?: string[] },
): RecipeWithVersions['versions'][number] => ({
  id: 'v1',
  kind: 'original',
  scope: 'household',
  scope_user_id: null,
  title: 'Soup',
  instructions: (over.steps ?? ['Simmer the lentils with the carrot.']).map((text) => ({ text })),
  is_locked: false,
  ingredients: names('lentil', 'carrot'),
  ...over,
});
const recipe = (id: string, ...versions: RecipeWithVersions['versions']): RecipeWithVersions => ({
  id,
  versions,
});

describe('recipesToCheck', () => {
  test('a recipe whose steps use every ingredient is not listed', () => {
    expect(recipesToCheck([recipe('r1', version({}))], [], 'me')).toEqual([]);
  });

  test('two or more ingredients no step mentions list the recipe, with the count', () => {
    const list = recipesToCheck(
      [recipe('r1', version({ ingredients: names('lentil', 'nutmeg', 'sour cream') }))],
      [],
      'me',
    );
    expect(list).toEqual([
      {
        id: 'r1',
        versionId: 'v1',
        title: 'Soup',
        unmatched: ['nutmeg', 'sour cream'],
        broken: [],
        lockedOriginal: false,
      },
    ]);
  });

  test('one unmatched ingredient does not list it', () => {
    expect(
      recipesToCheck([recipe('r1', version({ ingredients: names('lentil', 'salt') }))], [], 'me'),
    ).toEqual([]);
  });

  test('a broken name lists the recipe on its own', () => {
    const list = recipesToCheck(
      [recipe('r1', version({ ingredients: names('lentil', 'carrot (') }))],
      [],
      'me',
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ broken: ['carrot ('], unmatched: [] });
  });

  test('a recipe with no steps is listed only for its broken names', () => {
    const plain = version({ steps: [], instructions: [], ingredients: names('flour', 'water') });
    expect(recipesToCheck([recipe('r1', plain)], [], 'me')).toEqual([]);
    const broken = version({ instructions: [], ingredients: names('flour', 'each salt') });
    expect(recipesToCheck([recipe('r1', broken)], [], 'me')).toHaveLength(1);
  });

  test('broken names in a locked original say a re-import or a copy fixes them', () => {
    const locked = version({ is_locked: true, ingredients: names('lentil', 'carrot (') });
    expect(recipesToCheck([recipe('r1', locked)], [], 'me')[0]!.lockedOriginal).toBe(true);
    const edited = version({ is_locked: false, ingredients: names('lentil', 'carrot (') });
    expect(recipesToCheck([recipe('r1', edited)], [], 'me')[0]!.lockedOriginal).toBe(false);
  });

  test('a locked original that is only unmatched is not marked as a parser leftover', () => {
    const locked = version({ is_locked: true, ingredients: names('lentil', 'nutmeg', 'dill') });
    expect(recipesToCheck([recipe('r1', locked)], [], 'me')[0]!.lockedOriginal).toBe(false);
  });

  test("the version the recipe opens on is the one checked: the household's variant over the original", () => {
    const original = version({
      id: 'v-orig',
      is_locked: true,
      ingredients: names('lentil', 'carrot ('),
    });
    const fixed = version({
      id: 'v-ours',
      kind: 'variant',
      ingredients: names('lentil', 'carrot'),
    });
    expect(recipesToCheck([recipe('r1', original, fixed)], [], 'me')).toEqual([]);
    const stillBroken = version({
      id: 'v-ours',
      kind: 'variant',
      ingredients: names('lentil', 'carrot ('),
    });
    expect(recipesToCheck([recipe('r1', original, stillBroken)], [], 'me')[0]!.versionId).toBe(
      'v-ours',
    );
  });

  test("the viewer's own version is the one checked", () => {
    const original = version({ id: 'v-orig' });
    const mine = version({
      id: 'v-mine',
      kind: 'variant',
      scope: 'user',
      scope_user_id: 'me',
      ingredients: names('lentil', 'carrot ('),
    });
    expect(recipesToCheck([recipe('r1', original, mine)], [], 'me')[0]!.versionId).toBe('v-mine');
    // Someone else's personal version is not a version this viewer sees.
    expect(recipesToCheck([recipe('r1', original, mine)], [], 'someone-else')).toEqual([]);
  });

  test('the catalog is used: an alias lets a step use an ingredient', () => {
    const r = recipe(
      'r1',
      version({
        steps: ['Slice the scallions.', 'Serve.'],
        ingredients: names('green onion', 'nutmeg', 'dill'),
      }),
    );
    const list = recipesToCheck(
      [r],
      [{ canonical_name: 'green onion', aliases: [], category: null }],
      'me',
    );
    expect(list[0]!.unmatched).toEqual(['nutmeg', 'dill']);
  });

  test('sorted by title', () => {
    const broken = (id: string, title: string) =>
      recipe(id, version({ title, ingredients: names('lentil', 'carrot (') }));
    expect(
      recipesToCheck([broken('b', 'Zucchini bread'), broken('a', 'Apple pie')], [], 'me').map(
        (r) => r.title,
      ),
    ).toEqual(['Apple pie', 'Zucchini bread']);
  });
});
