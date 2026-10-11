// The library's browsing block (spec 4.1): heading, search box, filter/sort/
// chips row, the card grid with its empty and error states, and the filter
// sheet. Shared by LibraryPage (cards link to the recipe) and AddRecipePage
// (cards add it to a day), which differ only in what a card does. Every filter
// and the sort live in the URL. Curated Basketful recipes (P3-09) show only
// under the Basketful filter, so the default library stays the household's own.
import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpNarrowWide,
  BookOpen,
  Check,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import type { TagDef } from '@/features/tagging/detect';
import { cn } from '@/lib/utils';
import { useTagVocabulary } from './api';
import {
  cardMeta,
  filterRecipes,
  libraryParams,
  parseLibraryParams,
  SORT_LABELS,
  sortRecipes,
  TAG_FAMILIES,
  type LibraryRecipe,
  type LibraryState,
  type SortKey,
  type TagFamily,
} from './library';
import { useLibrary, useSearchIds, useSignedImageUrls } from './libraryApi';
import { tint } from './tints';

/** The library's state as the URL holds it. Filter changes push history so Back undoes them; typing replaces. */
export function useLibraryView() {
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => parseLibraryParams(params), [params]);
  const update = (patch: Partial<LibraryState>, replace = false) =>
    setParams(libraryParams({ ...state, ...patch }), { replace });
  return { state, update };
}

const FAMILY_LABEL: Record<TagFamily, string> = {
  cuisine: 'Cuisine',
  dish_type: 'Dish type',
  protein: 'Protein',
  diet: 'Diet',
};

function Chip({
  active,
  onClick,
  children,
  label,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[22px] px-4 text-[14px] font-medium whitespace-nowrap',
        active ? 'bg-ink text-surface' : 'bg-surface text-ink',
      )}
    >
      {children}
    </button>
  );
}

/** The card's shell: fixed height, tinted. The caller supplies the element (a link, a button) that wears it. */
export const cardClass = (recipe: LibraryRecipe) =>
  cn(
    'flex h-[196px] flex-col justify-between overflow-hidden rounded-card p-[18px] pb-4',
    tint(recipe.tint).card,
  );

/** What is inside a card. `corner` defaults to the arrow that says "opens the recipe". */
export function RecipeCardBody({
  recipe,
  thumb,
  corner,
}: {
  recipe: LibraryRecipe;
  thumb?: string;
  corner?: ReactNode;
}) {
  const { circle } = tint(recipe.tint);
  return (
    <>
      {/* The card height is fixed (spec 12), so the text block is the part that
          gives: it clips rather than pushing the thumbnail and arrow out. The
          clamps keep title, meta, and badge within the 98 px it has to spend. */}
      <div className="flex min-h-0 flex-1 flex-col items-start gap-1.5 overflow-hidden">
        <h2
          className={cn(
            'text-[16px] leading-[1.2] font-semibold',
            recipe.edited ? 'line-clamp-2' : 'line-clamp-3',
          )}
        >
          {recipe.title}
        </h2>
        <p
          className={cn('text-[12px] text-ink/70', recipe.edited ? 'line-clamp-1' : 'line-clamp-2')}
        >
          {cardMeta(recipe)}
        </p>
        {recipe.edited && (
          <span className="rounded-[12px] bg-surface/70 px-2.5 py-1 text-[12px]">edited</span>
        )}
      </div>
      <div className="flex shrink-0 items-end justify-between">
        {thumb ? (
          <img src={thumb} alt="" className="size-16 rounded-[18px] object-cover" />
        ) : (
          <span className="size-16" />
        )}
        {corner === undefined ? (
          <span className={cn('grid size-9 place-items-center rounded-full', circle)}>
            <ArrowRight className="size-4" />
          </span>
        ) : (
          corner
        )}
      </div>
    </>
  );
}

/** The library card: the whole card opens the recipe. */
export function RecipeLinkCard({ recipe, thumb }: { recipe: LibraryRecipe; thumb?: string }) {
  return (
    <Link to={`/recipes/${recipe.id}`} className={cardClass(recipe)}>
      <RecipeCardBody recipe={recipe} thumb={thumb} />
    </Link>
  );
}

function FilterSheet({
  open,
  onOpenChange,
  state,
  update,
  vocabulary,
  resultCount,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: LibraryState;
  update: (patch: Partial<LibraryState>) => void;
  vocabulary: TagDef[];
  resultCount: number;
}) {
  const [ingredient, setIngredient] = useState('');
  const toggleTag = (family: TagFamily, slug: string) => {
    const current = state.tags[family];
    const next = current.includes(slug) ? current.filter((s) => s !== slug) : [...current, slug];
    update({ tags: { ...state.tags, [family]: next } });
  };
  const addIngredient = (key: 'contains' | 'excludes') => {
    const term = ingredient.trim().toLowerCase();
    if (!term || state[key].includes(term)) return;
    update({ [key]: [...state[key], term] });
    setIngredient('');
  };
  const flags: [
    keyof LibraryState & ('favorites' | 'neverCooked' | 'archived' | 'basketful'),
    string,
  ][] = [
    ['favorites', 'Favorites only'],
    ['neverCooked', 'Never cooked'],
    ['archived', 'Archived'],
    ['basketful', 'Basketful recipes'],
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[85dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Tags within a family match any; diets must all apply.</SheetDescription>
        </SheetHeader>

        {TAG_FAMILIES.map((family) => {
          const tags = vocabulary.filter((t) => t.family === family);
          if (!tags.length) return null;
          return (
            <section key={family} className="flex flex-col gap-2">
              <h3 className="text-label text-muted uppercase">{FAMILY_LABEL[family]}</h3>
              <div className="flex flex-wrap gap-2">
                {tags.map((t) => {
                  const on = state.tags[family].includes(t.slug);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleTag(family, t.slug)}
                      className={cn(
                        'min-h-11 rounded-[22px] px-4 text-[14px] font-medium',
                        on ? 'bg-ink text-surface' : 'bg-blush/60 text-ink',
                      )}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        <section className="flex flex-col gap-2">
          <h3 className="text-label text-muted uppercase">Ingredient</h3>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addIngredient('contains');
            }}
          >
            <Input
              aria-label="Ingredient"
              placeholder="chicken thigh"
              value={ingredient}
              onChange={(e) => setIngredient(e.target.value)}
            />
            <Button type="submit" size="sm" className="h-12" disabled={!ingredient.trim()}>
              Has
            </Button>
            <Button
              type="button"
              size="sm"
              variant="surface"
              className="h-12"
              disabled={!ingredient.trim()}
              onClick={() => addIngredient('excludes')}
            >
              Without
            </Button>
          </form>
        </section>

        <section className="flex flex-col">
          {flags.map(([key, label]) => (
            <label key={key} className="flex min-h-12 items-center justify-between text-row">
              {label}
              <input
                type="checkbox"
                className="size-6 accent-olive"
                checked={state[key]}
                onChange={(e) => update({ [key]: e.target.checked })}
              />
            </label>
          ))}
        </section>

        <Button onClick={() => onOpenChange(false)}>
          Show {resultCount} {resultCount === 1 ? 'recipe' : 'recipes'}
        </Button>
      </SheetContent>
    </Sheet>
  );
}

export function LibraryBrowser({
  searchOpen,
  showHeading = true,
  renderCard,
}: {
  searchOpen: boolean;
  showHeading?: boolean;
  renderCard: (recipe: LibraryRecipe, thumb: string | undefined) => ReactNode;
}) {
  const { state, update } = useLibraryView();
  const library = useLibrary();
  const vocabulary = useTagVocabulary();
  const search = useSearchIds(state.q);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const recipes = useMemo(() => library.data ?? [], [library.data]);
  const searchIds = state.q.trim() && search.data ? search.data : null;
  const shown = useMemo(
    () => sortRecipes(filterRecipes(recipes, state, searchIds), state.sort, state.desc),
    [recipes, state, searchIds],
  );
  const thumbs = useSignedImageUrls(shown.flatMap((r) => (r.imagePath ? [r.imagePath] : [])));

  const labelFor = (family: TagFamily, slug: string) =>
    vocabulary.data?.find((t) => t.family === family && t.slug === slug)?.label ?? slug;

  const chips: { key: string; label: string; remove: () => void }[] = [
    ...TAG_FAMILIES.flatMap((family) =>
      state.tags[family].map((slug) => ({
        key: `${family}:${slug}`,
        label: labelFor(family, slug),
        remove: () =>
          update({
            tags: { ...state.tags, [family]: state.tags[family].filter((s) => s !== slug) },
          }),
      })),
    ),
    ...state.contains.map((term) => ({
      key: `has:${term}`,
      label: `Has ${term}`,
      remove: () => update({ contains: state.contains.filter((t) => t !== term) }),
    })),
    ...state.excludes.map((term) => ({
      key: `without:${term}`,
      label: `Without ${term}`,
      remove: () => update({ excludes: state.excludes.filter((t) => t !== term) }),
    })),
    ...(state.favorites
      ? [{ key: 'fav', label: 'Favorites', remove: () => update({ favorites: false }) }]
      : []),
    ...(state.neverCooked
      ? [{ key: 'never', label: 'Never cooked', remove: () => update({ neverCooked: false }) }]
      : []),
    ...(state.archived
      ? [{ key: 'archived', label: 'Archived', remove: () => update({ archived: false }) }]
      : []),
    ...(state.basketful
      ? [{ key: 'basketful', label: 'Basketful', remove: () => update({ basketful: false }) }]
      : []),
  ];

  // With nothing selected, offer the household's most-used tags as one-tap filters.
  const quickTags = useMemo(() => {
    const counts = new Map<string, { family: TagFamily; slug: string; label: string; n: number }>();
    for (const r of recipes) {
      if (r.archived || r.global) continue;
      for (const t of r.tags) {
        if (!TAG_FAMILIES.includes(t.family as TagFamily)) continue;
        const key = `${t.family}:${t.slug}`;
        const entry = counts.get(key) ?? {
          family: t.family as TagFamily,
          slug: t.slug,
          label: t.label,
          n: 0,
        };
        entry.n += 1;
        counts.set(key, entry);
      }
    }
    return [...counts.values()]
      .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
      .slice(0, 6);
  }, [recipes]);

  const clearFilters = () =>
    update({
      q: '',
      tags: { cuisine: [], dish_type: [], protein: [], diet: [] },
      contains: [],
      excludes: [],
      favorites: false,
      neverCooked: false,
      archived: false,
      basketful: false,
    });

  const activeCount = chips.length;
  const libraryEmpty =
    library.isSuccess &&
    !recipes.some((r) => !r.archived && !r.global) &&
    !state.archived &&
    !state.basketful;

  return (
    <>
      {showHeading && (
        <div className="my-5 flex flex-col gap-2">
          <p className="text-eyebrow text-muted">
            {state.archived ? 'Archived' : state.basketful ? 'Basketful' : 'Recipes'}
            {library.isSuccess && ` · ${shown.length}`}
          </p>
          <h1 className="text-heading">
            Something for <b className="font-bold">any weeknight</b>
          </h1>
        </div>
      )}

      {searchOpen && (
        <Input
          type="search"
          aria-label="Search recipes"
          placeholder="Title, ingredient, tag…"
          autoFocus
          value={state.q}
          onChange={(e) => update({ q: e.target.value }, true)}
          className="mb-4"
        />
      )}

      <div className="-mx-6 mb-4 flex gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none]">
        <Chip
          active={activeCount > 0}
          onClick={() => setFiltersOpen(true)}
          label={activeCount ? `Filters, ${activeCount} active` : 'Filters'}
        >
          <SlidersHorizontal className="size-4" />
          {activeCount > 0 && <span className="tabular-nums">{activeCount}</span>}
        </Chip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Sort: ${SORT_LABELS[state.sort]}`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[22px] bg-surface px-4 text-[14px] font-medium whitespace-nowrap"
            >
              {state.desc ? (
                <ArrowDownWideNarrow className="size-4" />
              ) : (
                <ArrowUpNarrowWide className="size-4" />
              )}
              {SORT_LABELS[state.sort]}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
              <DropdownMenuItem key={key} onSelect={() => update({ sort: key })}>
                {state.sort === key ? <Check /> : <span className="size-4" />}
                {SORT_LABELS[key]}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => update({ desc: !state.desc })}>
              {state.desc ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
              {state.desc ? 'Reverse: ascending' : 'Reverse: descending'}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {chips.length ? (
          chips.map((chip) => (
            <Chip key={chip.key} active onClick={chip.remove} label={`Remove ${chip.label}`}>
              {chip.label}
              <X className="size-4" />
            </Chip>
          ))
        ) : (
          <>
            <Chip active onClick={() => {}}>
              All
            </Chip>
            <Chip onClick={() => update({ basketful: true })}>Basketful</Chip>
            {quickTags.map((t) => (
              <Chip
                key={`${t.family}:${t.slug}`}
                onClick={() => update({ tags: { ...state.tags, [t.family]: [t.slug] } })}
              >
                {t.label}
              </Chip>
            ))}
          </>
        )}
      </div>

      {library.isPending ? (
        <div className="grid grid-cols-2 gap-3" aria-label="Loading recipes" data-motion-group>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[196px] rounded-card" />
          ))}
        </div>
      ) : library.isError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-card bg-surface p-4 text-row"
        >
          The library could not be loaded.
          <Button size="sm" variant="surface" onClick={() => library.refetch()}>
            Retry
          </Button>
        </div>
      ) : libraryEmpty ? (
        <EmptyState
          icon={<BookOpen />}
          action={
            <div className="flex flex-col gap-2">
              <Button asChild>
                <Link to="/recipes/import">From a link</Link>
              </Button>
              <Button variant="surface" asChild>
                <Link to="/recipes/import/paste">Paste text</Link>
              </Button>
              <Button variant="surface" asChild>
                <Link to="/recipes/import/pdf">Upload a PDF</Link>
              </Button>
              <Button variant="surface" asChild>
                <Link to="/recipes/new">By hand</Link>
              </Button>
              <Button variant="surface" onClick={() => update({ basketful: true })}>
                Browse Basketful recipes
              </Button>
            </div>
          }
        >
          No recipes yet. Add one from a link, pasted text or a PDF, or by hand.
        </EmptyState>
      ) : shown.length ? (
        <ul className="grid grid-cols-2 gap-3 pb-6 md:grid-cols-3" data-motion-group>
          {shown.map((recipe) => (
            <li key={recipe.id}>
              {renderCard(
                recipe,
                (recipe.imagePath && thumbs.data?.get(recipe.imagePath)) || undefined,
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<Search />}
          action={
            <Button variant="surface" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        >
          {state.q.trim() && search.isFetching ? 'Searching…' : 'No recipes match.'}
        </EmptyState>
      )}

      <FilterSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        state={state}
        update={update}
        vocabulary={vocabulary.data ?? []}
        resultCount={shown.length}
      />
    </>
  );
}
