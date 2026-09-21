// Library filtering, sorting, and URL state (spec 4.1). Pure: the whole
// library is loaded once and filtered here; only text search goes to the
// server (search_text), and arrives as a set of matching ids.
import type { TagDef } from '@/features/tagging/detect';
import { pickVersion, type VersionRef } from './versions';

export type TagFamily = 'cuisine' | 'dish_type' | 'protein' | 'diet';
export const TAG_FAMILIES: TagFamily[] = ['cuisine', 'dish_type', 'protein', 'diet'];
export type SortKey = 'title' | 'added' | 'updated' | 'cooked' | 'most' | 'time';

export interface LibraryState {
  q: string;
  tags: Record<TagFamily, string[]>;
  /** Ingredient filter: normalized names the active version must contain / must not. */
  contains: string[];
  excludes: string[];
  favorites: boolean;
  neverCooked: boolean;
  archived: boolean;
  /** Curated Basketful recipes instead of the household's own (P3-09). */
  basketful: boolean;
  sort: SortKey;
  desc: boolean;
}

export interface LibraryTag {
  family: TagDef['family'];
  slug: string;
  label: string;
}

/** One library row, already resolved to the version this user sees. */
export interface LibraryRecipe {
  id: string;
  title: string;
  tint: number;
  imagePath: string | null;
  /** The version this user sees: what "add to a day" puts on the plan. */
  versionId: string;
  versionServings: number | null;
  edited: boolean;
  tags: LibraryTag[];
  ingredientNames: string[];
  totalMinutes: number | null;
  favorite: boolean;
  archived: boolean;
  /** A curated Basketful recipe (household_id null), not the household's. */
  global: boolean;
  cookedCount: number;
  lastCookedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// URL keys. Spec example: ?cuisine=mexican,american&sort=-cooked
const FAMILY_PARAM: Record<TagFamily, string> = {
  cuisine: 'cuisine',
  dish_type: 'dish',
  protein: 'protein',
  diet: 'diet',
};
const SORTS: SortKey[] = ['title', 'added', 'updated', 'cooked', 'most', 'time'];
export const DEFAULT_SORT: { sort: SortKey; desc: boolean } = { sort: 'added', desc: true };

const list = (value: string | null) =>
  (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function parseLibraryParams(params: URLSearchParams): LibraryState {
  const rawSort = params.get('sort') ?? '';
  const key = rawSort.replace(/^-/, '') as SortKey;
  const sorted = SORTS.includes(key);
  return {
    q: params.get('q') ?? '',
    tags: Object.fromEntries(
      TAG_FAMILIES.map((f) => [f, list(params.get(FAMILY_PARAM[f]))]),
    ) as Record<TagFamily, string[]>,
    contains: list(params.get('ing')),
    excludes: list(params.get('without')),
    favorites: params.get('fav') === '1',
    neverCooked: params.get('never') === '1',
    archived: params.get('archived') === '1',
    basketful: params.get('basketful') === '1',
    sort: sorted ? key : DEFAULT_SORT.sort,
    desc: sorted ? rawSort.startsWith('-') : DEFAULT_SORT.desc,
  };
}

/** The inverse. Defaults are left out so a plain library has a clean URL. */
export function libraryParams(state: LibraryState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set('q', state.q);
  for (const f of TAG_FAMILIES)
    if (state.tags[f].length) params.set(FAMILY_PARAM[f], state.tags[f].join(','));
  if (state.contains.length) params.set('ing', state.contains.join(','));
  if (state.excludes.length) params.set('without', state.excludes.join(','));
  if (state.favorites) params.set('fav', '1');
  if (state.neverCooked) params.set('never', '1');
  if (state.archived) params.set('archived', '1');
  if (state.basketful) params.set('basketful', '1');
  if (state.sort !== DEFAULT_SORT.sort || state.desc !== DEFAULT_SORT.desc) {
    params.set('sort', `${state.desc ? '-' : ''}${state.sort}`);
  }
  return params;
}

/**
 * Spec 4.1 filters. Families combine with AND; cuisine, dish type, and
 * protein are OR within the family; diet is AND (each value is a
 * constraint). Ingredients match by substring of the active version's
 * normalized names. Archived is a view: it shows only archived recipes.
 * Basketful is a view too: curated recipes only, and never in the default
 * library, which stays the household's own.
 * `searchIds` is the server's match set for `q`, or null when not searching.
 */
export function filterRecipes(
  recipes: LibraryRecipe[],
  state: LibraryState,
  searchIds: Set<string> | null,
): LibraryRecipe[] {
  const lower = (s: string) => s.toLowerCase();
  return recipes.filter((r) => {
    if (r.archived !== state.archived) return false;
    if (r.global !== state.basketful) return false;
    if (searchIds && !searchIds.has(r.id)) return false;
    if (state.favorites && !r.favorite) return false;
    if (state.neverCooked && r.cookedCount > 0) return false;
    for (const family of TAG_FAMILIES) {
      const wanted = state.tags[family];
      if (!wanted.length) continue;
      const have = new Set(r.tags.filter((t) => t.family === family).map((t) => t.slug));
      const ok =
        family === 'diet' ? wanted.every((s) => have.has(s)) : wanted.some((s) => have.has(s));
      if (!ok) return false;
    }
    const names = r.ingredientNames.map(lower);
    const has = (term: string) => names.some((n) => n.includes(lower(term)));
    if (!state.contains.every(has)) return false;
    if (state.excludes.some(has)) return false;
    return true;
  });
}

/** Spec 4.1 sort. Missing values (never cooked, unknown time) always sort last. */
export function sortRecipes(
  recipes: LibraryRecipe[],
  sort: SortKey,
  desc: boolean,
): LibraryRecipe[] {
  const value = (r: LibraryRecipe): string | number | null => {
    switch (sort) {
      case 'title':
        return r.title.toLocaleLowerCase();
      case 'added':
        return r.createdAt;
      case 'updated':
        return r.updatedAt;
      case 'cooked':
        return r.lastCookedAt;
      case 'most':
        return r.cookedCount;
      case 'time':
        return r.totalMinutes;
    }
  };
  return [...recipes].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null || vb === null) return va === vb ? 0 : va === null ? 1 : -1;
    const cmp = typeof va === 'number' ? va - (vb as number) : String(va).localeCompare(String(vb));
    return (desc ? -cmp : cmp) || a.title.localeCompare(b.title);
  });
}

export const SORT_LABELS: Record<SortKey, string> = {
  title: 'Title A-Z',
  added: 'Recently added',
  updated: 'Recently updated',
  cooked: 'Last cooked',
  most: 'Most cooked',
  time: 'Total time',
};

export function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

/** Card meta line (spec 4.1): the first two tags, then total time. */
export function cardMeta(recipe: LibraryRecipe): string {
  const order: TagDef['family'][] = ['cuisine', 'dish_type', 'protein', 'diet', 'other'];
  const tags = [...recipe.tags]
    .sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family))
    .slice(0, 2)
    .map((t) => t.label);
  return [...tags, recipe.totalMinutes ? formatMinutes(recipe.totalMinutes) : null]
    .filter(Boolean)
    .join(' · ');
}

/** Words to prefix tsquery terms: "Tomat soup" -> "tomat:* & soup:*". Null when nothing searchable. */
export function toTsQuery(q: string): string | null {
  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return words.length ? words.map((w) => `${w}:*`).join(' & ') : null;
}

export interface LibraryRow {
  id: string;
  household_id: string | null;
  tint: number;
  image_path: string | null;
  is_favorite: boolean;
  is_archived: boolean;
  cooked_count: number;
  last_cooked_at: string | null;
  created_at: string;
  updated_at: string;
  versions: (VersionRef & {
    title: string;
    servings: number | null;
    prep_minutes: number | null;
    cook_minutes: number | null;
    ingredients: { name: string }[];
  })[];
  tags: { is_suppressed: boolean; tag: LibraryTag }[];
}

/** A database row plus this user's view preferences, as a LibraryRecipe. */
export function toLibraryRecipe(
  row: LibraryRow,
  prefs: Map<string, string>,
  userId: string | undefined,
): LibraryRecipe | null {
  const version = pickVersion(row.versions, { prefVersionId: prefs.get(row.id), userId });
  if (!version) return null;
  const minutes = (version.prep_minutes ?? 0) + (version.cook_minutes ?? 0);
  return {
    id: row.id,
    title: version.title,
    tint: row.tint,
    imagePath: row.image_path,
    versionId: version.id,
    versionServings: version.servings,
    edited: row.versions.some((v) => v.kind === 'variant'),
    tags: row.tags.filter((t) => !t.is_suppressed).map((t) => t.tag),
    ingredientNames: version.ingredients.map((i) => i.name),
    totalMinutes: minutes || null,
    favorite: row.is_favorite,
    archived: row.is_archived,
    global: row.household_id === null,
    cookedCount: row.cooked_count,
    lastCookedAt: row.last_cooked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
