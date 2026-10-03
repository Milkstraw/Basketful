// Spec 4.5 / screen 6: the plan at /plan/:weekStart. Seven day rows from the
// week start with meal toggles and notes, recipe cards with their photo,
// servings, and version, the Unscheduled bucket, header counts, copy last
// week, and "How was it?" thumbs on days that have passed. One meal a day, so
// a day's "Add" goes once the day is filled. Nothing drags here: a card is a
// link to its recipe, and the week is rearranged in the Rearrange sheet or
// through the card's "Move to…".
import { useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Moon,
  MoreHorizontal,
  Plus,
  ShoppingBasket,
  Shuffle,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { ServingsStepper } from '@/components/ServingsStepper';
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
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold } from '@/features/auth/AuthProvider';
import { usePlanDefaults } from '@/features/recipes/detailApi';
import { useSignedImageUrls } from '@/features/recipes/libraryApi';
import { tint } from '@/features/recipes/tints';
import { versionLabel } from '@/features/recipes/versions';
import { reportError } from '@/lib/report';
import { servingsMultiplier, weekStart as weekStartOf } from '@/lib/servings';
import { cn } from '@/lib/utils';
import {
  usePlan,
  useCopyLastWeek,
  useFinishPlan,
  useMovePlanRecipe,
  useRemovePlanRecipe,
  useRestorePlanRecipe,
  useSetPlanDay,
  useSetRating,
  useSwapPlanRecipes,
  useUpdatePlanRecipe,
  WEEK_NOT_EMPTY,
} from './api';
import { useGenerateList } from './listApi';
import {
  listOutOfDate,
  cardMeta,
  cardServings,
  cardVersion,
  dayTakesRecipe,
  planCounts,
  planImagePaths,
  planRows,
  resolveDrop,
  type PlanDayRow,
  type PlanDrop,
  type PlanRecipe,
} from './plan';
import { RearrangeSheet } from './RearrangeSheet';
import {
  activeWeekStart,
  addDays,
  dayLabel,
  isDateString,
  isPastDay,
  weekName,
  weekRangeLabel,
} from './weeks';

/** /plan opens the week containing today. Spec: docs/specs/FIX-open-on-current-week.md. */
export function PlanRedirect() {
  const household = useHousehold();
  const defaults = usePlanDefaults(household.data?.household_id);
  // The start day is the only thing the answer depends on, so an error falls
  // back to the default week rather than holding the screen.
  if (defaults.isError) {
    return <Navigate to={`/plan/${weekStartOf(new Date(), 0)}`} replace />;
  }
  if (!defaults.data) return <PlanSkeleton />;
  return (
    <Navigate to={`/plan/${activeWeekStart(new Date(), defaults.data.weekStartDow)}`} replace />
  );
}

function PlanSkeleton() {
  return (
    <>
      <TopBar />
      <div className="my-5 flex flex-col gap-2" aria-label="Loading plan">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-9 w-3/4" />
      </div>
      <div className="flex flex-col gap-2" data-motion-group>
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-[68px] rounded-[20px]" />
        ))}
      </div>
    </>
  );
}

function DayToggle({
  on,
  label,
  disabled,
  onChange,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  // Spec 12: 40 x 24 switch, olive on, sand off, inside a 48 px tap target.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="grid size-12 shrink-0 place-items-center disabled:opacity-50"
    >
      <span
        className={cn(
          'relative h-6 w-10 rounded-full transition-colors',
          on ? 'bg-olive' : 'bg-sand',
        )}
      >
        <span
          className={cn(
            'absolute top-[3px] size-[18px] rounded-full bg-surface transition-[left]',
            on ? 'left-[19px]' : 'left-[3px]',
          )}
        />
      </span>
    </button>
  );
}

function RecipeCard({
  recipe,
  thumb,
  past,
  index,
  count,
  onEdit,
  onRemove,
  onStep,
  onMoveTo,
}: {
  recipe: PlanRecipe;
  /** Signed URL for the recipe's stored photo, when it has one (4.4a). */
  thumb?: string;
  past: boolean;
  index: number;
  count: number;
  onEdit: () => void;
  onRemove: () => void;
  onStep: (delta: -1 | 1) => void;
  onMoveTo: () => void;
}) {
  const version = cardVersion(recipe);
  const title = version?.title ?? 'Recipe';
  const setRating = useSetRating();
  const rate = (rating: 'up' | 'down') =>
    setRating.mutate(
      { recipeId: recipe.recipe_id, rating: recipe.recipe.rating === rating ? null : rating },
      {
        onError: (error) => {
          reportError(error, { action: 'rate recipe' });
          toast.error('Could not save the rating. Try again.');
        },
      },
    );
  return (
    <div
      className={cn(
        'relative flex flex-col rounded-[20px] py-1.5 pr-1 pl-1.5',
        tint(recipe.recipe.tint).card,
      )}
    >
      <div className="flex items-center gap-2">
        {/*
          Spec 12: the whole card opens the recipe, photo included — a 56 px
          thumbnail at 18 px radius. A recipe with no photo has no square at
          all; the title takes the room instead.
        */}
        <Link
          to={`/recipes/${recipe.recipe_id}${recipe.version_id ? `?version=${recipe.version_id}` : ''}`}
          className="flex min-h-12 grow items-center gap-2"
        >
          {thumb && (
            <img src={thumb} alt="" className="size-14 shrink-0 rounded-[18px] object-cover" />
          )}
          <span className={cn('flex min-w-0 flex-col gap-0.5', !thumb && 'pl-1.5')}>
            <span className="line-clamp-2 text-[15px] leading-tight font-semibold">{title}</span>
            <span className="truncate text-[12px] text-ink/70">{cardMeta(recipe)}</span>
          </span>
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`${title} actions`}
              className="grid h-12 w-10 shrink-0 place-items-center text-ink/55"
            >
              <MoreHorizontal className="size-5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <SlidersHorizontal /> Servings and version
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onMoveTo}>
              <ArrowRightLeft /> Move to…
            </DropdownMenuItem>
            {count > 1 && (
              <>
                <DropdownMenuItem disabled={index === 0} onSelect={() => onStep(-1)}>
                  <ArrowUp /> Move up
                </DropdownMenuItem>
                <DropdownMenuItem disabled={index === count - 1} onSelect={() => onStep(1)}>
                  <ArrowDown /> Move down
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem asChild>
              <Link to={`/recipes/${recipe.recipe_id}`}>
                <ExternalLink /> Open recipe
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 /> Remove from plan
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {past && (
        <div className="flex items-center gap-1 pb-1 text-[12px] text-ink/70">
          How was it?
          {(['up', 'down'] as const).map((rating) => {
            const Icon = rating === 'up' ? ThumbsUp : ThumbsDown;
            const selected = recipe.recipe.rating === rating;
            return (
              <button
                key={rating}
                type="button"
                aria-label={rating === 'up' ? 'Would make again' : 'Would not make again'}
                aria-pressed={selected}
                onClick={() => rate(rating)}
                className="grid size-12 place-items-center"
              >
                <span
                  className={cn(
                    'grid size-8 place-items-center rounded-full',
                    selected ? 'bg-ink text-surface' : 'bg-surface/70',
                  )}
                >
                  <Icon className="size-4" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Servings and version for one card (4.5: "the version and servings can be changed from the card"). */
function CardSheet({
  recipe,
  planId,
  onClose,
}: {
  recipe: PlanRecipe | null;
  planId: string | undefined;
  onClose: () => void;
}) {
  const update = useUpdatePlanRecipe();
  const [wanted, setWanted] = useState<number | null>(null);
  const [versionId, setVersionId] = useState<string | null>(null);
  if (!recipe || !planId) return null;
  const current = cardVersion(recipe);
  const chosen = recipe.recipe.versions.find((v) => v.id === versionId) ?? current;
  const servings = wanted ?? cardServings(recipe) ?? 4;
  const versions = [...recipe.recipe.versions].sort((a, b) =>
    a.kind === b.kind ? 0 : a.kind === 'original' ? -1 : 1,
  );

  const save = () =>
    update.mutate(
      {
        id: recipe.id,
        planId,
        multiplier: chosen?.servings ? servingsMultiplier(servings, chosen.servings) : undefined,
        versionId: chosen && chosen.id !== recipe.version_id ? chosen.id : undefined,
      },
      {
        onSuccess: onClose,
        onError: (error) => {
          reportError(error, { action: 'update plan recipe' });
          toast.error('Could not save. Try again.');
        },
      },
    );

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader className="p-0">
          <SheetTitle>{chosen?.title}</SheetTitle>
          <SheetDescription>
            {chosen?.servings
              ? `Recipe makes ${chosen.servings}`
              : 'Yield unknown, amounts as written'}
          </SheetDescription>
        </SheetHeader>
        {versions.length > 1 && (
          <div
            role="radiogroup"
            aria-label="Version"
            className="flex gap-1.5 self-start rounded-full bg-bg-top p-[5px]"
          >
            {versions.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={v.id === chosen?.id}
                onClick={() => setVersionId(v.id)}
                className={cn(
                  'min-h-11 rounded-full px-[18px] text-[14px] font-medium',
                  v.id === chosen?.id ? 'bg-ink text-surface' : 'text-muted',
                )}
              >
                {versionLabel(v)}
              </button>
            ))}
          </div>
        )}
        {chosen?.servings ? (
          <div className="self-start">
            <ServingsStepper
              value={servings}
              onStep={(d) => setWanted((w) => Math.max(1, (w ?? cardServings(recipe) ?? 4) + d))}
            />
          </div>
        ) : null}
        <Button onClick={save} disabled={update.isPending}>
          {update.isPending ? 'Saving…' : 'Save'}
        </Button>
      </SheetContent>
    </Sheet>
  );
}

/** A meal day already holding a card other than the one being moved. */
const dayFull = (day: PlanDayRow, movingId?: string) =>
  day.has_meal && !dayTakesRecipe(day, movingId);

/**
 * "Move to…" (4.5, the card menu's way to the same rules as the Rearrange
 * sheet): every night is a choice. A night that is off turns on, and a night
 * with its meal already trades places with this card.
 */
function MoveSheet({
  recipe,
  week,
  days,
  onMove,
  onClose,
}: {
  recipe: PlanRecipe | null;
  week: string;
  days: PlanDayRow[];
  onMove: (day: number | null) => void;
  onClose: () => void;
}) {
  const option =
    'flex min-h-12 items-center justify-between gap-3 rounded-[18px] bg-bg-top px-4 text-left text-row disabled:opacity-50';
  return (
    <Sheet open={!!recipe} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>Move {recipe ? cardVersion(recipe)?.title : ''}</SheetTitle>
          <SheetDescription>
            Pick a night. A night that is off turns on, and a night that already has its meal trades
            places with this one.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-1.5">
          {days.map((d) => {
            const label = Object.values(dayLabel(week, d.day)).join(' ');
            const taken = dayFull(d, recipe?.id)
              ? (cardVersion(d.recipes[0]!)?.title ?? 'a recipe')
              : '';
            const why = taken ? `swap with ${taken}` : !d.has_meal ? 'turns the night on' : '';
            return (
              <button
                key={d.day}
                type="button"
                aria-label={why ? `${label}, ${why}` : label}
                disabled={recipe?.day === d.day}
                onClick={() => onMove(d.day)}
                className={option}
              >
                {label}
                <span className="truncate text-[13px] text-muted">{why}</span>
              </button>
            );
          })}
          <button
            type="button"
            disabled={recipe?.day === null}
            onClick={() => onMove(null)}
            className={option}
          >
            Unscheduled
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function NoteSheet({
  day,
  label,
  note,
  onSave,
  onClose,
}: {
  day: number | null;
  label: string;
  note: string;
  onSave: (note: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(note);
  return (
    <Sheet open={day !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader className="p-0">
          <SheetTitle>{label}: no meal</SheetTitle>
          <SheetDescription>A note for the night, like leftovers or eating out.</SheetDescription>
        </SheetHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(value);
          }}
        >
          <Input
            aria-label="Note"
            placeholder="Leftovers"
            value={value}
            maxLength={60}
            onChange={(e) => setValue(e.target.value)}
            // The note is this sheet's only job, so it opens ready to type (#97).
            autoFocus
          />
          <Button type="submit">Save note</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export function PlanPage() {
  const params = useParams();
  const navigate = useNavigate();
  const household = useHousehold();
  const householdId = household.data?.household_id;
  const defaults = usePlanDefaults(householdId);
  const week = params.weekStart ?? '';
  const valid = isDateString(week);
  const plan = usePlan(valid ? householdId : undefined, week);
  const setDay = useSetPlanDay(householdId, week);
  const copy = useCopyLastWeek(householdId, week);
  const remove = useRemovePlanRecipe();
  const restore = useRestorePlanRecipe();
  const [editing, setEditing] = useState<PlanRecipe | null>(null);
  const [noteDay, setNoteDay] = useState<number | null>(null);
  const [moving, setMoving] = useState<PlanRecipe | null>(null);
  const move = useMovePlanRecipe(householdId, week);
  const swap = useSwapPlanRecipes(householdId, week);
  const generateList = useGenerateList();
  const finishPlan = useFinishPlan();
  // 4.4a: one signed-URL request for every photo on the week's cards.
  const thumbs = useSignedImageUrls(planImagePaths(plan.data ?? null));
  const [finishing, setFinishing] = useState(false);
  const [rearranging, setRearranging] = useState(false);

  if (!valid) return <Navigate to="/plan" replace />;
  if (household.isPending || plan.isPending || defaults.isPending) return <PlanSkeleton />;

  const today = new Date();
  const dow = defaults.data?.weekStartDow ?? 0;
  const rows = planRows(plan.data ?? null);
  const { dinners, daysOff } = planCounts(plan.data ?? null);
  const empty = !plan.data?.recipes.length;
  const outOfDate = listOutOfDate(plan.data ?? null);

  const fail = (action: string, message: string) => (error: Error) => {
    reportError(error, { action });
    toast.error(message);
  };

  const toggle = (day: number, on: boolean, count: number) =>
    setDay.mutate(
      { day, hasMeal: on, note: null },
      {
        onSuccess: () => {
          if (!on && count) toast(`${count} moved to Unscheduled`);
        },
        onError: fail('toggle plan day', 'Could not change the day. Try again.'),
      },
    );

  const removeCard = (recipe: PlanRecipe) =>
    remove.mutate(
      { id: recipe.id, planId: plan.data!.id },
      {
        onSuccess: () =>
          // Spec 12 "Undo": removing a recipe from the plan offers Undo, no confirm.
          toast(`Removed ${cardVersion(recipe)?.title ?? 'recipe'}`, {
            duration: 5000,
            action: {
              label: 'Undo',
              onClick: () =>
                restore.mutate(
                  { planId: plan.data!.id, recipe },
                  { onError: fail('restore plan recipe', 'Could not undo. Add it again.') },
                ),
            },
          }),
        onError: fail('remove plan recipe', 'Could not remove the recipe. Try again.'),
      },
    );

  const generate = () =>
    generateList.mutate(plan.data!.id, {
      onSuccess: () =>
        toast.success('List is ready', {
          action: { label: 'Open', onClick: () => navigate(`/plan/${week}/shop`) },
        }),
      onError: fail('generate list', 'Could not build the list. Try again.'),
    });

  const finish = (rollOver: boolean) =>
    finishPlan.mutate(
      { planId: plan.data!.id, rollOver },
      {
        onSuccess: (nextPlanId) => {
          setFinishing(false);
          toast.success(nextPlanId ? 'Done. Unbought items moved to next week' : 'Week is done');
        },
        onError: fail('finish plan', 'Could not finish the week. Try again.'),
      },
    );

  const copyLastWeek = () =>
    copy.mutate(undefined, {
      onSuccess: () => toast.success('Copied last week'),
      onError: (error) => {
        const code = (error as { code?: string }).code;
        if (code === 'P0002') return void toast('Last week has no plan to copy');
        if (code === WEEK_NOT_EMPTY) return void toast('This week already has a plan');
        fail('copy last week', 'Could not copy last week. Try again.')(error);
      },
    });

  const moveCard = (id: string, day: number | null, index: number, turnDayOn = false) =>
    move.mutate(
      { id, day, index, turnDayOn },
      { onError: fail('move plan recipe', 'Could not move the recipe. Try again.') },
    );

  /** What the Rearrange sheet and "Move to…" both end in (4.5): a move or a swap. */
  const applyDrop = (drop: PlanDrop) => {
    if (!drop) return;
    if (drop.kind === 'swap') {
      return void swap.mutate(
        { a: drop.a, b: drop.b },
        { onError: fail('swap plan recipes', 'Could not swap the meals. Try again.') },
      );
    }
    moveCard(drop.id, drop.day, drop.index, drop.turnDayOn);
  };

  const pick = (day: number | null) => navigate(`/plan/${week}/add/${day ?? 'u'}`);

  const card = (recipe: PlanRecipe, past: boolean, index: number, list: PlanRecipe[]) => (
    <RecipeCard
      key={recipe.id}
      recipe={recipe}
      thumb={(recipe.recipe.image_path && thumbs.data?.get(recipe.recipe.image_path)) || undefined}
      past={past}
      index={index}
      count={list.length}
      onEdit={() => setEditing(recipe)}
      onRemove={() => removeCard(recipe)}
      onStep={(delta) => moveCard(recipe.id, recipe.day, index + delta)}
      onMoveTo={() => setMoving(recipe)}
    />
  );

  const addButton = (day: number | null, label: string) => (
    <button
      type="button"
      aria-label={`Add a recipe to ${label}`}
      onClick={() => pick(day)}
      className="flex min-h-12 items-center gap-2 rounded-[20px] px-3 text-[14px] text-muted"
    >
      <span className="grid size-8 place-items-center rounded-full bg-surface shadow-hairline">
        <Plus className="size-4" />
      </span>
      Add
    </button>
  );

  const nameOfWeek = weekName(week, today, dow);
  const noteRow = noteDay === null ? null : rows.days[noteDay];

  return (
    <>
      <TopBar
        actions={
          <>
            <Button
              variant="surface"
              size="circle"
              aria-label="Previous week"
              onClick={() => navigate(`/plan/${addDays(week, -7)}`)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="surface"
              size="circle"
              aria-label="Next week"
              onClick={() => navigate(`/plan/${addDays(week, 7)}`)}
            >
              <ChevronRight />
            </Button>
            {/*
              4.7: the way through to this week's list. Without it the Shop tab
              was the only route, and that opens the week it thinks is active,
              which is not the week being looked at here.
            */}
            <Button
              variant="surface"
              size="circle"
              aria-label="This week's list"
              onClick={() => navigate(`/plan/${week}/shop`)}
            >
              <ShoppingBasket />
            </Button>
          </>
        }
      />

      <div className="my-5 flex flex-col gap-2">
        <p className="text-eyebrow text-muted">
          {nameOfWeek === 'This week' || nameOfWeek === 'Next week' || nameOfWeek === 'Last week'
            ? `${nameOfWeek} · ${weekRangeLabel(week)}`
            : nameOfWeek}
          {daysOff > 0 && ` · ${daysOff} ${daysOff === 1 ? 'night' : 'nights'} off`}
        </p>
        <h1 className="text-heading">
          {dinners} {dinners === 1 ? 'dinner' : 'dinners'} <b className="font-bold">planned</b>
        </h1>
        {(plan.data?.recipes.length || plan.data?.generated_at) && (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button
              onClick={generate}
              disabled={generateList.isPending}
              className={cn(outOfDate && 'bg-warn hover:bg-warn/90')}
            >
              {outOfDate ? <TriangleAlert /> : <ShoppingBasket />}
              {generateList.isPending
                ? 'Building…'
                : plan.data.generated_at
                  ? 'Regenerate list'
                  : 'Generate list'}
            </Button>
            {plan.data.generated_at && plan.data.status !== 'done' && (
              <Button variant="surface" onClick={() => setFinishing(true)}>
                <CalendarCheck /> Finish shopping
              </Button>
            )}
            {/* 4.5: dragging lives in this sheet, not on the day rows. */}
            {!!plan.data.recipes.length && (
              <Button variant="surface" onClick={() => setRearranging(true)}>
                <Shuffle /> Rearrange
              </Button>
            )}
            {outOfDate && (
              <p role="status" className="text-[13px] text-warn">
                List is out of date
              </p>
            )}
          </div>
        )}
        {plan.data?.status === 'done' && (
          <p className="text-[13px] text-muted">This week is done.</p>
        )}
      </div>

      {plan.isError && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-card bg-surface p-4 text-row"
        >
          The plan could not be loaded.
          <Button size="sm" variant="surface" onClick={() => plan.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {empty && !plan.isError && (
        <div className="mb-4 flex items-center gap-3 rounded-card bg-surface p-4">
          <CalendarDays className="size-5 shrink-0 text-muted" />
          <p className="grow text-[14px]">Nothing planned yet. Add a recipe to a day.</p>
          <Button size="sm" variant="surface" onClick={copyLastWeek} disabled={copy.isPending}>
            <Copy /> Copy last week
          </Button>
        </div>
      )}

      <>
        <ol className="flex flex-col gap-2" aria-label="Days" data-motion-group>
          {rows.days.map((d) => {
            const { weekday, date } = dayLabel(week, d.day);
            const label = `${weekday} ${date}`;
            const past = isPastDay(week, d.day, today);
            return (
              <li
                key={d.day}
                aria-label={label}
                className={cn('flex gap-2', d.has_meal ? 'items-start' : 'items-center')}
              >
                <div
                  className={cn(
                    'flex w-10 shrink-0 flex-col items-center',
                    d.has_meal && 'pt-2.5',
                    (past || !d.has_meal) && 'text-muted',
                  )}
                >
                  <span className="text-[12px] font-semibold text-muted">{weekday}</span>
                  <span className="text-[16px] font-medium">{date}</span>
                </div>
                {d.has_meal ? (
                  <div className="flex grow flex-col gap-2">
                    {d.recipes.map((r, i) => card(r, past, i, d.recipes))}
                    {/* One meal a day (4.5): the "Add" is there until the day has one. */}
                    {d.recipes.length === 0 && addButton(d.day, label)}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setNoteDay(d.day)}
                    aria-label={`${label} note: ${d.note || 'none'}`}
                    className="flex min-h-12 grow items-center gap-2 rounded-[20px] border-[1.5px] border-dashed border-[#D9CEC5] px-3.5 text-left text-[14px] text-muted"
                  >
                    <Moon className="size-4 shrink-0" />
                    {d.note || 'No meal · add a note'}
                  </button>
                )}
                <DayToggle
                  on={d.has_meal}
                  label={`${label} has a meal`}
                  disabled={setDay.isPending}
                  onChange={(on) => toggle(d.day, on, d.recipes.length)}
                />
              </li>
            );
          })}
        </ol>

        <section className="mt-5 flex flex-col gap-2 pb-6" aria-label="Unscheduled">
          <h2 className="text-[13px] font-semibold tracking-[0.6px] text-muted uppercase">
            Unscheduled
          </h2>
          <div className="flex flex-col gap-2">
            {rows.unscheduled.map((r, i) => card(r, false, i, rows.unscheduled))}
            {addButton(null, 'Unscheduled')}
          </div>
        </section>
      </>

      <Dialog open={finishing} onOpenChange={setFinishing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Finish shopping?</DialogTitle>
            <DialogDescription>
              The week is marked done and each recipe counts as cooked. Items not checked or skipped
              can move to next week&apos;s list, at the same store.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="surface" onClick={() => finish(false)} disabled={finishPlan.isPending}>
              Just finish
            </Button>
            <Button onClick={() => finish(true)} disabled={finishPlan.isPending}>
              Move to next week
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MoveSheet
        recipe={moving}
        week={week}
        days={rows.days}
        onClose={() => setMoving(null)}
        onMove={(day) => {
          applyDrop(resolveDrop(rows, moving!.id, day));
          setMoving(null);
        }}
      />

      <RearrangeSheet
        open={rearranging}
        onOpenChange={setRearranging}
        week={week}
        rows={rows}
        thumbs={thumbs.data}
        onDrop={applyDrop}
      />

      <CardSheet
        key={editing?.id}
        recipe={editing}
        planId={plan.data?.id}
        onClose={() => setEditing(null)}
      />
      <NoteSheet
        key={noteDay ?? 'closed'}
        day={noteDay}
        label={noteRow ? Object.values(dayLabel(week, noteRow.day)).join(' ') : ''}
        note={noteRow?.note ?? ''}
        onClose={() => setNoteDay(null)}
        onSave={(note) =>
          setDay.mutate(
            { day: noteDay!, hasMeal: false, note },
            {
              onSuccess: () => setNoteDay(null),
              onError: fail('save day note', 'Could not save the note. Try again.'),
            },
          )
        }
      />
    </>
  );
}
