// P1-11: "Re-import" replaces an imported recipe's locked original (spec 4.4,
// 4.6). The lock trigger lets only service_role through, so the browser sends
// the reviewed preview here and this function, after checking the caller
// belongs to the recipe's household, saves it with the service role.
// Variants and tags are left alone.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  authenticateRequest,
  supabaseUserLookup,
  unauthorized,
  type Authenticate,
} from './lib/auth';
import { logEvent, reportError } from './lib/report';

export interface ReimportBody {
  recipeId: string;
  version: Record<string, unknown> & { title: string };
  ingredients: unknown[];
  /** Import fields: source_url, source_url_normalized, source_domain, image_source_url, import_snapshot, imported_at. */
  recipe: Record<string, unknown>;
}

export interface Deps {
  authenticate: Authenticate;
  /** True when the user is a member of the household that owns the recipe. */
  canEdit: (userId: string, recipeId: string) => Promise<boolean>;
  saveOriginal: (body: ReimportBody) => Promise<{ version_id: string }>;
}

const json = (status: number, body: unknown) => Response.json(body, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMPORT_FIELDS = [
  'source_url',
  'source_url_normalized',
  'source_domain',
  'image_source_url',
  'import_snapshot',
  'imported_at',
];

function parseBody(value: unknown): ReimportBody | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as Record<string, unknown>;
  const version = body.version as Record<string, unknown> | undefined;
  const recipe = body.recipe as Record<string, unknown> | undefined;
  if (
    typeof body.recipeId !== 'string' ||
    !UUID.test(body.recipeId) ||
    !version ||
    typeof version.title !== 'string' ||
    !version.title.trim() ||
    !Array.isArray(body.ingredients) ||
    !recipe ||
    typeof recipe !== 'object'
  ) {
    return null;
  }
  // Only import fields reach p_recipe; nothing else on the container changes.
  const importFields = Object.fromEntries(
    Object.entries(recipe).filter(([key]) => IMPORT_FIELDS.includes(key)),
  );
  return {
    recipeId: body.recipeId,
    version: version as ReimportBody['version'],
    ingredients: body.ingredients,
    recipe: importFields,
  };
}

export function createHandler(deps: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    const auth = await authenticateRequest(req, deps.authenticate);
    if ('failure' in auth) return unauthorized('reimport_recipe', auth.failure);
    const userId = auth.userId;

    const body = parseBody(await req.json().catch(() => null));
    if (!body) return json(400, { error: 'bad_request' });

    // Same answer for "no such recipe" and "not yours", so ids are not probed.
    if (!(await deps.canEdit(userId, body.recipeId))) return json(404, { error: 'not_found' });

    try {
      const saved = await deps.saveOriginal(body);
      logEvent('reimport_recipe', { outcome: 'ok', recipe_id: body.recipeId });
      return json(200, { recipeId: body.recipeId, versionId: saved.version_id });
    } catch (error) {
      reportError(error, { event: 'reimport_recipe', recipe_id: body.recipeId });
      return json(500, { error: 'internal', message: 'Re-import failed' });
    }
  };
}

export function supabaseDeps(admin: SupabaseClient): Pick<Deps, 'canEdit' | 'saveOriginal'> {
  return {
    canEdit: async (userId, recipeId) => {
      const recipe = await admin
        .from('recipes')
        .select('household_id')
        .eq('id', recipeId)
        .maybeSingle();
      if (recipe.error) throw recipe.error;
      if (!recipe.data) return false;
      const member = await admin
        .from('household_members')
        .select('id')
        .eq('household_id', recipe.data.household_id)
        .eq('user_id', userId)
        .maybeSingle();
      if (member.error) throw member.error;
      return member.data !== null;
    },
    saveOriginal: async (body) => {
      const { data, error } = await admin.rpc('save_recipe_version', {
        p_kind: 'original',
        p_recipe_id: body.recipeId,
        p_version: body.version,
        p_ingredients: body.ingredients,
        p_recipe: body.recipe,
      });
      if (error) throw error;
      return (data as { version_id: string }[])[0]!;
    },
  };
}

export default async (req: Request) => {
  const authenticate = supabaseUserLookup('reimport_recipe');
  const url = Netlify.env.get('SUPABASE_URL');
  const key = Netlify.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!authenticate || !url || !key) return json(500, { error: 'misconfigured' });
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return createHandler({ authenticate, ...supabaseDeps(admin) })(req);
};
