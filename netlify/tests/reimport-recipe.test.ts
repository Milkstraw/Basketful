// @vitest-environment node
import { describe, expect, test, vi } from 'vitest';
import { createHandler, type Deps } from '../functions/reimport-recipe.mts';

const RECIPE = '6f399218-bba5-49b2-a8b0-328fbbaba1e4';

function handler(overrides: Partial<Deps> = {}) {
  const deps: Deps = {
    authenticate: async (jwt) =>
      jwt === 'good'
        ? { userId: 'user-1' }
        : jwt === 'no-household'
          ? { failure: 'no_household' }
          : { failure: 'no_session' },
    canEdit: vi.fn(
      async (userId: string, recipeId: string) => userId === 'user-1' && recipeId === RECIPE,
    ),
    saveOriginal: vi.fn(async () => ({ version_id: 'v-1' })),
    ...overrides,
  };
  return { deps, run: createHandler(deps) };
}

const body = {
  recipeId: RECIPE,
  version: { title: 'Soup', servings: 4, instructions: [] },
  ingredients: [{ raw_text: '1 cup stock', name: 'stock' }],
  recipe: {
    source_url: 'https://example.com/soup',
    import_snapshot: { '@type': 'Recipe' },
    household_id: 'someone-elses',
    is_archived: true,
  },
};

const post = (payload: unknown, token: string | null = 'good') =>
  new Request('https://basketful.netlify.app/.netlify/functions/reimport-recipe', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(payload),
  });

describe('reimport-recipe', () => {
  test('rejects a missing or invalid JWT before touching the database', async () => {
    const { deps, run } = handler();
    expect((await run(post(body, null))).status).toBe(401);
    expect((await run(post(body, 'forged'))).status).toBe(401);
    expect(deps.canEdit).not.toHaveBeenCalled();
    expect(deps.saveOriginal).not.toHaveBeenCalled();
  });

  test('a recipe outside the caller household is a 404 and nothing is saved', async () => {
    const { deps, run } = handler({ canEdit: async () => false });
    expect((await run(post(body))).status).toBe(404);
    expect(deps.saveOriginal).not.toHaveBeenCalled();
  });

  test('saves the original with only the import fields on the container', async () => {
    const { deps, run } = handler();
    const res = await run(post(body));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ recipeId: RECIPE, versionId: 'v-1' });
    expect(deps.saveOriginal).toHaveBeenCalledWith({
      recipeId: RECIPE,
      version: body.version,
      ingredients: body.ingredients,
      recipe: { source_url: 'https://example.com/soup', import_snapshot: { '@type': 'Recipe' } },
    });
  });

  test.each([
    [{ ...body, recipeId: 'not-a-uuid' }],
    [{ ...body, version: { title: '  ' } }],
    [{ ...body, ingredients: 'nope' }],
    [{ recipeId: RECIPE }],
  ])('bad body is a 400', async (payload) => {
    expect((await handler().run(post(payload))).status).toBe(400);
  });

  test('a save error is a 500 and is reported', async () => {
    const { run } = handler({ saveOriginal: async () => Promise.reject(new Error('boom')) });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await run(post(body))).status).toBe(500);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
