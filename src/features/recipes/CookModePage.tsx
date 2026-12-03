// P3-04 / PLAN.md screen 9: /recipes/:id/cook?version=&servings=. Full
// screen (no nav pill), larger type, one step at a time with big
// previous/next targets, a collapsible ingredient panel scaled to the
// chosen servings, and a wake lock so the screen stays on while cooking.
// Exit returns to the detail page for the version being cooked: a step back
// when the detail page opened it, otherwise a replace, so Back never lands on
// Cook mode again (#80).
import { ChefHat, ChevronLeft, ChevronRight, Lock, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { ErrorCode } from '@/components/ErrorCode';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold, useSession } from '@/features/auth/AuthProvider';
import { useHouseholdPlan } from '@/features/settings/planApi';
import { isFree } from '@/lib/plan';
import { formatAmount } from '@/lib/units';
import { useWakeLock } from '@/lib/useWakeLock';
import { cn } from '@/lib/utils';
import { highlightStep, openedFromRecipe } from './cookMode';
import { useIngredients, useRecipe, useViewPref } from './detailApi';
import { AlsoNeeded, StepIngredientList } from './StepIngredients';
import { NO_STEPS, useStepMatches } from './stepLists';
import { pickVersion } from './versions';

export function CookModePage() {
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const session = useSession();
  const recipe = useRecipe(id);
  const pref = useViewPref(id);
  const [stepIndex, setStepIndex] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  useWakeLock();

  const data = recipe.data;
  const version = data
    ? pickVersion(data.versions, {
        queryVersionId: search.get('version'),
        prefVersionId: pref.data,
        userId: session?.user.id,
      })
    : undefined;
  const ingredients = useIngredients(version?.id);
  const household = useHousehold();
  const plan = useHouseholdPlan();
  const stepMatches = useStepMatches(
    version?.instructions ?? NO_STEPS,
    ingredients.data,
    data?.household_id ?? household.data?.household_id,
  );

  // #146: a screen gate. Cook mode shows what the recipe page already shows,
  // so there is nothing for the database to hold back.
  if (isFree(plan.data)) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-[720px] flex-col gap-4 p-6">
        <Button
          variant="surface"
          size="circle"
          aria-label="Exit cook mode"
          onClick={() => void navigate(`/recipes/${id}`, { replace: true })}
        >
          <X />
        </Button>
        <EmptyState
          icon={<Lock />}
          action={
            <Button asChild>
              <Link to="/settings">See your plan</Link>
            </Button>
          }
        >
          Cook mode shows one step at a time in large type and keeps the screen on. It is part of
          premium.
        </EmptyState>
      </div>
    );
  }
  if (recipe.isPending || pref.isPending || plan.isLoading) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-[720px] flex-col gap-4 p-6">
        <Skeleton className="h-11 w-11 rounded-full" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (recipe.isError || !data || !version) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-[720px] flex-col gap-4 p-6">
        <Button
          variant="surface"
          size="circle"
          aria-label="Exit cook mode"
          onClick={() => void navigate('/recipes', { replace: true })}
        >
          <X />
        </Button>
        <EmptyState icon={<ChefHat />} action={recipe.isError && <ErrorCode code="E1210" />}>
          This recipe could not be loaded.
        </EmptyState>
      </div>
    );
  }

  const servingsParam = Number(search.get('servings'));
  // #77: the recipe's own yield unless the page asked for more or fewer; an
  // unknown yield has no count and shows the amounts as written.
  const servings = servingsParam > 0 ? servingsParam : version.servings;
  const multiplier = version.servings && servings ? servings / version.servings : 1;
  const steps = version.instructions ?? [];
  const step = steps[stepIndex];
  const names = (ingredients.data ?? []).map((r) => r.name);
  const parts = step ? highlightStep(step.text, names) : [];
  const exit = () => {
    if (openedFromRecipe(location.state)) void navigate(-1);
    else {
      // #77: back onto the plan card it was cooked from, if any.
      const card = search.get('planRecipe');
      const params = new URLSearchParams({
        version: version.id,
        ...(card ? { planRecipe: card } : {}),
      });
      void navigate(`/recipes/${id}?${params}`, { replace: true, state: { servings } });
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[720px] flex-col gap-5 p-6 pb-[max(24px,env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <Button variant="surface" size="circle" aria-label="Exit cook mode" onClick={exit}>
          <X />
        </Button>
        <p className="truncate text-eyebrow text-muted">{version.title}</p>
        <span className="size-11 shrink-0" aria-hidden />
      </header>

      {ingredients.data?.length ? (
        <details open className="rounded-card bg-surface p-5">
          <summary className="cursor-pointer text-card-title select-none">
            {servings ? `Ingredients for ${servings}` : 'Ingredients'}
          </summary>
          <ul className="mt-3 flex flex-col gap-2.5">
            {ingredients.data.map((row) => (
              <li key={row.position} className="flex items-baseline gap-3 text-row">
                <span className="w-16 shrink-0 font-semibold text-olive-ink tabular-nums">
                  {formatAmount(row.quantity, row.quantity_max, row.unit, multiplier)}
                </span>
                <span>{row.name}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="flex grow flex-col justify-center gap-3">
        {steps.length ? (
          <>
            <p className="text-eyebrow text-muted">
              Step {stepIndex + 1} of {steps.length}
              {step?.section ? ` · ${step.section}` : ''}
            </p>
            <p className="text-cook">
              {parts.map((part, i) =>
                part.matched ? (
                  <mark key={i} className="rounded-[4px] bg-card-yellow px-0.5 text-ink">
                    {part.text}
                  </mark>
                ) : (
                  <span key={i}>{part.text}</span>
                ),
              )}
            </p>
            <StepIngredientList
              items={stepMatches?.steps[stepIndex]}
              rows={ingredients.data ?? []}
              multiplier={multiplier}
              className="flex flex-col gap-1 text-row text-muted"
            />
            {stepIndex === steps.length - 1 && (
              <AlsoNeeded
                matches={stepMatches}
                rows={ingredients.data ?? []}
                multiplier={multiplier}
                className="text-row text-muted"
              />
            )}
          </>
        ) : (
          <p className="text-cook text-muted">No steps for this recipe.</p>
        )}
      </div>

      {steps.length > 1 && (
        <div className="flex gap-3">
          <Button
            type="button"
            variant="surface"
            className={cn('h-16 grow text-[16px]')}
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="size-6" /> Previous
          </Button>
          <Button
            type="button"
            className={cn('h-16 grow text-[16px]')}
            disabled={stepIndex >= steps.length - 1}
            onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
          >
            Next <ChevronRight className="size-6" />
          </Button>
        </div>
      )}
    </div>
  );
}
