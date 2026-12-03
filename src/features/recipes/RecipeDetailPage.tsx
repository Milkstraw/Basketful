// Spec 4.3 / screen 4: recipe detail at /recipes/:id?version=. Image, title
// with the source link, version switcher, servings stepper that scales the
// ingredients, times, tags, ingredients and steps by section, notes, cooked
// stats, Add to this week, Re-detect tags, Archive. Servings start at the
// recipe's yield; opened from a plan card (?planRecipe=, #77) they start at
// the card's and a change updates the card. A curated Basketful
// recipe (household_id null, P3-09) is read-only here: its one action is
// "Add to our library", which copies it into the household and opens the copy.
import {
  Archive,
  ArchiveRestore,
  BookPlus,
  Check,
  ChefHat,
  Clock,
  ExternalLink,
  ImageOff,
  MoreHorizontal,
  Palette,
  Pencil,
  Sparkles,
  Star,
  StarOff,
  Trash2,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { EmptyState } from '@/components/EmptyState';
import { ErrorCode } from '@/components/ErrorCode';
import { ServingsStepper } from '@/components/ServingsStepper';
import { toastError } from '@/components/toastError';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold, useSession } from '@/features/auth/AuthProvider';
import { usePlanCard } from '@/features/plans/api';
import { AddToWeekSheet } from '@/features/plans/AddToWeekSheet';
import { plannedFor } from '@/features/plans/plan';
import { dayLabel, isDateString } from '@/features/plans/weeks';
import type { TagDef } from '@/features/tagging/detect';
import type { Step } from '@/lib/instructions';
import type { StepMatches } from '@/lib/ingredients/stepMatch';
import { planLimitMessage } from '@/lib/plan';
import { servingsMultiplier } from '@/lib/servings';
import { formatAmount } from '@/lib/units';
import { cn } from '@/lib/utils';
import { useTagVocabulary, type IngredientRow } from './api';
import {
  useAddCuratedRecipe,
  useAddToWeek,
  useDeleteVariant,
  useIngredients,
  usePlanDefaults,
  useRecipe,
  useRedetectTags,
  useSetArchived,
  useSetTint,
  useSetViewPref,
  useViewPref,
  recipeKey,
  type DetailTag,
  type DetailVersion,
  type RecipeDetail,
} from './detailApi';
import { FROM_RECIPE, returnServings } from './cookMode';
import { AlsoNeeded, StepIngredientList } from './StepIngredients';
import { usePageServings } from './plannedServings';
import { NO_STEPS, useStepMatches } from './stepLists';
import { copyRecipeImage, useSignedImageUrl } from './images';
import { useSetFavorite } from './libraryApi';
import { TINTS } from './tints';
import { diffVersions, type DiffInput } from './versionDiff';
import { VersionDiffSheet } from './VersionDiffSheet';
import { pickVersion, versionLabel } from './versions';

const TAG_TINT: Record<TagDef['family'], string> = {
  cuisine: 'bg-card-blush',
  dish_type: 'bg-card-yellow',
  protein: 'bg-card-lavender',
  diet: 'bg-card-sage',
  other: 'bg-card-lilac',
};

/** "Grilled Chicken Tacos" -> Grilled Chicken <b>Tacos</b>, the heading style from spec 12. */
function Title({ text }: { text: string }) {
  const cut = text.lastIndexOf(' ');
  if (cut < 0) return <b className="font-bold">{text}</b>;
  return (
    <>
      {text.slice(0, cut + 1)}
      <b className="font-bold">{text.slice(cut + 1)}</b>
    </>
  );
}

function cookedText(recipe: RecipeDetail): string {
  if (!recipe.cooked_count) return 'Not cooked yet';
  const times = recipe.cooked_count === 1 ? 'once' : `${recipe.cooked_count} times`;
  if (!recipe.last_cooked_at) return `Cooked ${times}`;
  const last = new Date(recipe.last_cooked_at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  return `Cooked ${times} · last ${last}`;
}

function bySection<T extends { section?: string | null }>(items: T[]) {
  const groups: { section: string | null; items: T[] }[] = [];
  for (const item of items) {
    const section = item.section ?? null;
    const last = groups.at(-1);
    if (last && last.section === section) last.items.push(item);
    else groups.push({ section, items: [item] });
  }
  return groups;
}

/** DetailVersion + its ingredient rows -> the plain shape versionDiff.ts compares. */
function diffInput(version: DetailVersion, rows: IngredientRow[]): DiffInput {
  return {
    title: version.title,
    servings: version.servings,
    prepMinutes: version.prep_minutes,
    cookMinutes: version.cook_minutes,
    notes: version.notes,
    ingredients: rows,
    instructions: version.instructions ?? [],
  };
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="pt-1.5 text-label text-muted uppercase">{children}</p>;
}

function Hero({ recipe }: { recipe: RecipeDetail }) {
  const signed = useSignedImageUrl(recipe.image_path);
  const queryClient = useQueryClient();
  const [retrying, setRetrying] = useState(false);

  if (recipe.image_path) {
    return signed.data ? (
      <img src={signed.data} alt="" className="aspect-[4/3] w-full rounded-card object-cover" />
    ) : (
      <Skeleton className="aspect-[4/3] w-full rounded-card" />
    );
  }
  // Spec 4.4a: an import whose image copy failed shows a placeholder and a retry.
  const householdId = recipe.household_id;
  if (!recipe.image_source_url || !householdId) return null;
  const retry = async () => {
    setRetrying(true);
    const path = await copyRecipeImage({
      householdId,
      recipeId: recipe.id,
      imageUrl: recipe.image_source_url!,
    });
    setRetrying(false);
    if (path) await queryClient.invalidateQueries({ queryKey: recipeKey(recipe.id) });
    // copyRecipeImage reports the failure itself (images.ts).
    else toastError('E1222', 'The image still could not be copied.');
  };
  return (
    <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-card bg-sand text-muted">
      <ImageOff className="size-8" />
      <Button variant="surface" onClick={retry} disabled={retrying}>
        {retrying ? 'Copying…' : 'Retry image'}
      </Button>
    </div>
  );
}

function Tags({ tags }: { tags: DetailTag[] }) {
  const shown = tags.filter((t) => !t.is_suppressed);
  if (!shown.length) return null;
  return (
    <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
      {shown.map(({ tag, source }) => {
        // Spec 12 badges: an unconfirmed (auto) diet tag is a dotted outline.
        const unconfirmed = tag.family === 'diet' && source === 'auto';
        return (
          <li
            key={tag.id}
            className={cn(
              'inline-flex items-center rounded-[12px] px-2.5 py-1 text-[12px] font-medium',
              unconfirmed ? 'border border-dotted border-muted text-muted' : TAG_TINT[tag.family],
            )}
          >
            {unconfirmed ? `${tag.label} · auto` : tag.label}
          </li>
        );
      })}
    </ul>
  );
}

function Ingredients({ rows, multiplier }: { rows: IngredientRow[]; multiplier: number }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Ingredients</h2>
      {bySection(rows).map((group, g) => (
        <div key={g} className="flex flex-col gap-2.5">
          {group.section && <SectionLabel>{group.section}</SectionLabel>}
          <ul className="flex flex-col gap-2.5">
            {group.items.map((row) => (
              <li key={row.position} className="flex items-baseline gap-3 text-row">
                <span className="w-16 shrink-0 font-semibold text-olive-ink tabular-nums">
                  {formatAmount(row.quantity, row.quantity_max, row.unit, multiplier)}
                </span>
                <span className="min-w-0 grow">
                  {row.name}
                  {row.prep_note && <span className="text-muted">, {row.prep_note}</span>}
                  {row.is_optional && (
                    <span className="ml-2 rounded-full border border-dashed border-warn-line px-2 text-[12px] text-warn">
                      optional
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Steps({
  steps,
  matches,
  rows,
  multiplier,
}: {
  steps: Step[];
  matches: StepMatches | null;
  rows: IngredientRow[];
  multiplier: number;
}) {
  if (!steps.length) return null;
  // Numbering runs on across sections.
  const numbered = steps.map((step, i) => ({ ...step, n: i + 1 }));
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Steps</h2>
      {bySection(numbered).map((group, g) => (
        <div key={g} className="flex flex-col gap-3">
          {group.section && <SectionLabel>{group.section}</SectionLabel>}
          <ol className="flex flex-col gap-3">
            {group.items.map((step) => (
              <li key={step.n} className="flex gap-3 text-row">
                <span className="w-6 shrink-0 font-semibold text-olive-ink tabular-nums">
                  {step.n}
                </span>
                <div className="min-w-0 grow">
                  <span>{step.text}</span>
                  <StepIngredientList
                    items={matches?.steps[step.n - 1]}
                    rows={rows}
                    multiplier={multiplier}
                  />
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}
      <AlsoNeeded matches={matches} rows={rows} multiplier={multiplier} />
    </section>
  );
}

export function RecipeDetailPage() {
  const { id = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const session = useSession();
  const household = useHousehold();
  const recipe = useRecipe(id);
  const pref = useViewPref(id);
  const defaults = usePlanDefaults(recipe.data?.household_id ?? household.data?.household_id);
  const vocabulary = useTagVocabulary();
  const setPref = useSetViewPref(id);
  const setArchived = useSetArchived(id);
  const redetect = useRedetectTags(recipe.data);
  const addToWeek = useAddToWeek();
  const addCurated = useAddCuratedRecipe();
  const deleteVariant = useDeleteVariant(id);
  const setFavorite = useSetFavorite(id);
  const setTint = useSetTint(id);
  const [colorOpen, setColorOpen] = useState(false);
  const location = useLocation();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const navigate = useNavigate();
  // Arrived from the add screen (P5-07): ?week=<week start>&day=<n|u>, so Add finishes the job.
  const pickWeek = search.get('week') ?? undefined;
  const pickDayParam = search.get('day') ?? '';
  const picking = isDateString(pickWeek) && /^([0-6]|u)$/.test(pickDayParam);
  const pickDay = pickDayParam === 'u' ? null : Number(pickDayParam);

  const data = recipe.data;
  const versions = [...(data?.versions ?? [])].sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === 'original' ? -1 : 1,
  );
  const version = data
    ? pickVersion(versions, {
        queryVersionId: search.get('version'),
        prefVersionId: pref.data,
        userId: session?.user.id,
      })
    : undefined;
  const ingredients = useIngredients(version?.id);
  // #77: opened from a plan card. A card that is gone, or another recipe's, is
  // no card; and its servings belong to its version (the original once a
  // variant it used is deleted, as cardVersion has it), so with another
  // version on screen the page is a scratch view.
  const planCardId = search.get('planRecipe');
  const planCard = usePlanCard(planCardId);
  const cardVersionId =
    planCard.data?.recipe_id === id
      ? (
          versions.find((v) => v.id === planCard.data?.version_id) ??
          versions.find((v) => v.kind === 'original')
        )?.id
      : undefined;
  const card = cardVersionId && cardVersionId === version?.id ? planCard.data! : null;
  const { servings, step } = usePageServings({
    yieldServings: version?.servings ?? null,
    card,
    // Back from Cook mode returns to this entry, which kept the servings shown.
    returned: returnServings(location.state),
  });
  const steps = version?.instructions ?? NO_STEPS;
  const stepMatches = useStepMatches(
    steps,
    ingredients.data,
    recipe.data?.household_id ?? household.data?.household_id,
  );
  const originalVersion = versions.find((v) => v.kind === 'original');
  const viewingVariant = version?.kind === 'variant';
  const originalIngredients = useIngredients(viewingVariant ? originalVersion?.id : undefined);
  const [diffOpen, setDiffOpen] = useState(false);
  // ponytail: recomputed every render rather than memoized — a recipe's
  // ingredient/step lists are small, and the diff only ever renders behind
  // the closed "n changes" sheet.
  const diff =
    viewingVariant && version && originalVersion && ingredients.data && originalIngredients.data
      ? diffVersions(
          diffInput(originalVersion, originalIngredients.data),
          diffInput(version, ingredients.data),
        )
      : null;

  if (recipe.isPending || pref.isPending || (planCardId && planCard.isPending)) {
    return (
      <>
        <TopBar back />
        <div className="mt-5 flex flex-col gap-4">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-12 w-1/2" />
          <Skeleton className="h-64" />
        </div>
      </>
    );
  }
  if (recipe.isError || !data || !version) {
    return (
      <>
        <TopBar back />
        <div className="mt-5">
          <EmptyState icon={<ImageOff />} action={recipe.isError && <ErrorCode code="E1210" />}>
            {recipe.isError
              ? 'This recipe could not be loaded.'
              : 'This recipe is not in your library.'}
          </EmptyState>
        </div>
      </>
    );
  }

  const curated = data.household_id === null;
  // An unknown yield cannot scale (4.5): no stepper, amounts as written, planned at 1x.
  const scalable = !!version.servings;
  const multiplier = version.servings ? servings / version.servings : 1;
  const minutes = (version.prep_minutes ?? 0) + (version.cook_minutes ?? 0);

  const cookParams = new URLSearchParams({ version: version.id });
  if (scalable) cookParams.set('servings', String(servings));
  // So Cook mode's own exit, when it cannot step back, still lands on the card.
  if (card) cookParams.set('planRecipe', card.id);
  const cookPath = `/recipes/${data.id}/cook?${cookParams}`;
  // #80: Cook mode's exit steps back to this entry rather than pushing a new
  // one, and the servings live in state, so leave them on the entry first.
  const keepServings = () =>
    void navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: { ...(location.state as object | null), servings } },
    );

  const choose = (versionId: string) => {
    if (search.has('version')) {
      search.delete('version');
      setSearch(search, { replace: true });
    }
    if (session) setPref.mutate({ userId: session.user.id, versionId });
  };

  const archive = (archived: boolean) =>
    setArchived.mutate(archived, {
      onSuccess: () => {
        if (!archived) return void toast.success('Back in the library');
        // Spec 12 "Undo": archive shows a 5-second Undo instead of a confirm.
        toast('Recipe archived', {
          duration: 5000,
          action: { label: 'Undo', onClick: () => setArchived.mutate(false) },
        });
      },
      onError: (error) => {
        toastError(
          'E1212',
          planLimitMessage(error) ?? 'Could not update the recipe. Try again.',
          error,
          {
            action: 'archive recipe',
          },
        );
      },
    });

  const runRedetect = () => {
    if (!vocabulary.data || !ingredients.data) return;
    redetect.mutate(
      {
        version,
        ingredientNames: ingredients.data.map((r) => r.name),
        vocabulary: vocabulary.data,
      },
      {
        onSuccess: ({ insert, delete: removed }) =>
          toast.success(
            insert.length || removed.length
              ? `Tags updated: ${insert.length} added, ${removed.length} removed`
              : 'Tags are up to date',
          ),
        onError: (error) => {
          toastError('E1215', 'Could not re-detect tags. Try again.', error, {
            action: 'redetect tags',
          });
        },
      },
    );
  };

  const removeVariant = () =>
    deleteVariant.mutate(version.id, {
      onSuccess: () => {
        setConfirmDelete(false);
        if (search.has('version')) {
          search.delete('version');
          setSearch(search, { replace: true });
        }
        toast.success('Showing the original again');
      },
      onError: (error) => {
        toastError('E1217', 'Could not delete this version. Try again.', error, {
          action: 'delete variant',
        });
      },
    });

  const addToLibrary = () => {
    const householdId = household.data?.household_id;
    if (!householdId) return;
    addCurated.mutate(
      { recipeId: data.id, householdId },
      {
        onSuccess: (copyId) => {
          toast.success('Added to your library');
          // Picking for a plan day carries on from the copy.
          const pick = picking
            ? `?${new URLSearchParams({ week: pickWeek!, day: pickDayParam })}`
            : '';
          navigate(`/recipes/${copyId}${pick}`, { replace: true });
        },
        onError: (error) => {
          toastError('E1218', 'Could not add the recipe. Try again.', error, {
            action: 'add curated recipe',
          });
        },
      },
    );
  };

  const add = (week: string, day: number | null) => {
    const where = day === null ? 'Unscheduled' : Object.values(dayLabel(week, day)).join(' ');
    addToWeek.mutate(
      {
        recipeId: data.id,
        versionId: version.id,
        weekStart: week,
        multiplier: servingsMultiplier(servings, version.servings),
        day,
      },
      {
        onSuccess: () => {
          setAddOpen(false);
          toast.success(`Added to ${where}${scalable ? `, ${servings} servings` : ''}`);
          if (picking) navigate(`/plan/${week}`);
        },
        onError: (error) => {
          toastError('E1513', 'Could not add to the plan. Try again.', error, {
            action: 'add to week',
          });
        },
      },
    );
  };

  const addToWeekButton = (
    <Button
      className="min-w-0 grow"
      onClick={() => (picking ? add(pickWeek!, pickDay) : setAddOpen(true))}
      disabled={addToWeek.isPending || !defaults.data}
    >
      {addToWeek.isPending
        ? 'Adding…'
        : picking
          ? `Add to ${pickDay === null ? 'Unscheduled' : Object.values(dayLabel(pickWeek!, pickDay)).join(' ')}`
          : 'Add to this week'}
    </Button>
  );

  return (
    <>
      <TopBar
        back
        actions={
          <>
            {data.source_url && (
              <a
                href={data.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-11 items-center gap-2 rounded-full bg-surface pr-1.5 pl-4 text-[13px] font-medium shadow-hairline"
              >
                {data.source_domain}
                <span className="grid size-8 place-items-center rounded-full bg-blush">
                  <ExternalLink className="size-4" aria-label="Open the original page" />
                </span>
              </a>
            )}
            {!curated && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="surface" size="circle" aria-label="More actions">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={runRedetect}
                    disabled={!vocabulary.data || !ingredients.data || redetect.isPending}
                  >
                    <Sparkles /> Re-detect tags
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() =>
                      setFavorite.mutate(!data.is_favorite, {
                        onError: (error) => {
                          toastError('E1213', 'Could not update the recipe. Try again.', error, {
                            action: 'favorite recipe',
                          });
                        },
                      })
                    }
                  >
                    {data.is_favorite ? <StarOff /> : <Star />}
                    {data.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setColorOpen(true)}>
                    <Palette /> Card color
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => archive(!data.is_archived)}>
                    {data.is_archived ? <ArchiveRestore /> : <Archive />}
                    {data.is_archived ? 'Unarchive' : 'Archive'}
                  </DropdownMenuItem>
                  {version.kind === 'variant' && (
                    <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                      <Trash2 /> Delete {versionLabel(version).toLowerCase()}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      />

      <Sheet open={colorOpen} onOpenChange={setColorOpen}>
        <SheetContent>
          <SheetHeader className="p-0">
            <SheetTitle>Card color</SheetTitle>
            <SheetDescription>The color of this recipe's card in the library.</SheetDescription>
          </SheetHeader>
          <div role="radiogroup" aria-label="Card color" className="grid grid-cols-3 gap-3">
            {TINTS.map((t, index) => {
              const selected = data.tint === index;
              return (
                <button
                  key={t.name}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={setTint.isPending}
                  onClick={() =>
                    setTint.mutate(index, {
                      onSuccess: () => setColorOpen(false),
                      onError: (error) => {
                        toastError('E1214', 'Could not change the color. Try again.', error, {
                          action: 'set card color',
                        });
                      },
                    })
                  }
                  className={cn(
                    'flex h-20 flex-col items-start justify-between rounded-[18px] p-3 text-left text-[14px] font-medium',
                    t.card,
                    selected && 'ring-3 ring-ink',
                  )}
                >
                  {t.name}
                  <span
                    className={cn('grid size-7 place-items-center self-end rounded-full', t.circle)}
                  >
                    {selected && <Check className="size-4" />}
                  </span>
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>

      {/* Spec 12: "Delete our version" is one of the two actions that confirm with a dialog. */}
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {versionLabel(version).toLowerCase()}?</DialogTitle>
            <DialogDescription>
              Your changes to {version.title} are removed and the original is shown again. Plans
              that use this version switch to the original.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="surface" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={removeVariant}
              disabled={deleteVariant.isPending}
            >
              {deleteVariant.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {data.household_id && (
        <AddToWeekSheet
          open={addOpen}
          onOpenChange={setAddOpen}
          householdId={data.household_id}
          weekStartDow={defaults.data?.weekStartDow ?? 0}
          servings={scalable ? servings : null}
          pending={addToWeek.isPending}
          onPick={add}
        />
      )}

      <div className="mt-5 flex flex-col gap-5 pb-6">
        {/* Arrived from the add screen the intent is already "put this on that day", so it leads (P5-08). */}
        {picking && !curated && (
          <div className="sticky top-0 z-10 -mx-1 flex bg-bg-top px-1 pb-2">{addToWeekButton}</div>
        )}
        <Hero recipe={data} />

        <div className="flex flex-col gap-2">
          <p className="text-eyebrow text-muted">
            {curated ? (
              'Basketful recipe'
            ) : (
              <>
                {cookedText(data)}
                {data.is_favorite && ' · Favorite'}
                {data.is_archived && ' · Archived'}
              </>
            )}
          </p>
          <h1 className="text-heading">
            <Title text={version.title} />
          </h1>
        </div>

        {versions.length > 1 && (
          <div
            role="radiogroup"
            aria-label="Version"
            className="flex gap-1.5 self-start rounded-full bg-surface p-[5px]"
          >
            {versions.map((v) => (
              <button
                key={v.id}
                role="radio"
                aria-checked={v.id === version.id}
                onClick={() => choose(v.id)}
                className={cn(
                  'min-h-11 rounded-full px-[18px] text-[14px] font-medium',
                  v.id === version.id ? 'bg-ink text-surface' : 'text-muted',
                )}
              >
                {versionLabel(v)}
              </button>
            ))}
          </div>
        )}

        {viewingVariant && diff && (
          <button
            type="button"
            onClick={() => setDiffOpen(true)}
            className="self-start text-[13px] font-medium text-olive-ink underline underline-offset-2"
          >
            {diff.count} change{diff.count === 1 ? '' : 's'}
          </button>
        )}

        {(scalable || minutes > 0) && (
          <div className="flex flex-wrap items-center gap-2.5">
            {scalable && <ServingsStepper value={servings} onStep={step} />}
            {minutes > 0 && (
              <div className="flex items-center gap-1.5 rounded-[22px] bg-surface px-4 py-3 text-[14px] font-medium">
                <Clock className="size-4" />
                {minutes} min
              </div>
            )}
          </div>
        )}
        {(card || !scalable || servings !== version.servings) && (
          <div className="-mt-3 flex flex-col gap-0.5 text-[12px] text-muted">
            {card && (
              <p>
                {plannedFor(card.plan.week_start, card.day)}
                {scalable && ' · changes update the plan'}
              </p>
            )}
            {!scalable ? (
              <p>Yield unknown, amounts as written</p>
            ) : (
              servings !== version.servings && <p>Recipe makes {version.servings}</p>
            )}
          </div>
        )}

        <Tags tags={data.tags} />

        {ingredients.isPending ? (
          <Skeleton className="h-48" />
        ) : ingredients.data?.length ? (
          <Ingredients rows={ingredients.data} multiplier={multiplier} />
        ) : null}

        <Steps
          steps={steps}
          matches={stepMatches}
          rows={ingredients.data ?? []}
          multiplier={multiplier}
        />

        {version.notes && (
          <section className="flex flex-col gap-2 rounded-card bg-surface p-5">
            <h2 className="text-card-title">Notes</h2>
            <p className="text-row whitespace-pre-line">{version.notes}</p>
          </section>
        )}

        {curated ? (
          <div className="flex gap-2.5">
            <Button
              className="grow"
              onClick={addToLibrary}
              disabled={addCurated.isPending || !household.data}
            >
              <BookPlus />
              {addCurated.isPending ? 'Adding…' : 'Add to our library'}
            </Button>
            <Button variant="surface" size="icon" aria-label="Cook mode" asChild>
              <Link to={cookPath} state={FROM_RECIPE} onClick={keepServings}>
                <ChefHat />
              </Link>
            </Button>
          </div>
        ) : (
          <div className="flex gap-2.5">
            {!picking && addToWeekButton}
            <Button variant="surface" size="icon" aria-label="Cook mode" asChild>
              <Link to={cookPath} state={FROM_RECIPE} onClick={keepServings}>
                <ChefHat />
              </Link>
            </Button>
            <Button
              variant="olive"
              size="icon"
              aria-label={`Edit ${versionLabel(version).toLowerCase()}`}
              asChild
            >
              <Link to={`/recipes/${data.id}/edit?version=${version.id}`}>
                <Pencil />
              </Link>
            </Button>
          </div>
        )}
      </div>

      {diff && (
        <VersionDiffSheet
          open={diffOpen}
          onOpenChange={setDiffOpen}
          originalLabel="Original"
          variantLabel={versionLabel(version)}
          diff={diff}
        />
      )}
    </>
  );
}
