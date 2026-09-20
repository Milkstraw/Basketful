// Spec 4.5a: the plan day's "+" lands here, /plan/:weekStart/add/:day. The
// library's search and filters, but a tap on a card puts the recipe on the day
// and an Undo toast takes it back. Full screen, no nav pill, like cook mode. A
// numbered day closes the screen once it has its meal; Unscheduled stays open
// because a pile takes more than one.
import { Eye, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useHousehold } from '@/features/auth/AuthProvider';
import { useRemovePlanRecipe } from '@/features/plans/api';
import { dayLabel, isDateString } from '@/features/plans/weeks';
import { servingsMultiplier } from '@/lib/servings';
import { reportError } from '@/lib/report';
import { useAddToWeek, usePlanDefaults } from './detailApi';
import { cardClass, LibraryBrowser, RecipeCardBody, useLibraryView } from './LibraryBrowser';
import type { LibraryRecipe } from './library';

export function AddRecipePage() {
  const { weekStart, day: dayParam } = useParams();
  if (!isDateString(weekStart) || !/^([0-6]|u)$/.test(dayParam ?? '')) {
    return <Navigate to="/plan" replace />;
  }
  return <AddScreen weekStart={weekStart} dayParam={dayParam!} />;
}

function AddScreen({ weekStart, dayParam }: { weekStart: string; dayParam: string }) {
  const day = dayParam === 'u' ? null : Number(dayParam);
  const where = day === null ? 'Unscheduled' : Object.values(dayLabel(weekStart, day)).join(' ');
  const navigate = useNavigate();
  const household = useHousehold();
  const defaults = usePlanDefaults(household.data?.household_id);
  const addToWeek = useAddToWeek();
  const remove = useRemovePlanRecipe();
  const { state, update } = useLibraryView();
  const [searchOpen, setSearchOpen] = useState(!!state.q);

  const add = (recipe: LibraryRecipe) => {
    // isPending, not a per-card flag: one impatient double-tap must not make two rows.
    if (addToWeek.isPending || !defaults.data) return;
    // Curated Basketful recipes are not the household's to plan until copied (P3-09).
    if (recipe.global) return void toast.error('Add it to your library first, from its page.');
    addToWeek.mutate(
      {
        recipeId: recipe.id,
        versionId: recipe.versionId,
        weekStart,
        multiplier: servingsMultiplier(defaults.data.defaultServings, recipe.versionServings),
        day,
      },
      {
        onSuccess: ({ id, planId }) => {
          let undone = false;
          toast.success(`Added to ${where}`, {
            action: {
              label: 'Undo',
              onClick: () => {
                if (undone || !planId) return;
                undone = true;
                remove.mutate({ id, planId });
              },
            },
          });
          if (day !== null) navigate(`/plan/${weekStart}`);
        },
        onError: (error) => {
          reportError(error, { action: 'add to day' });
          toast.error('Could not add that recipe. Try again.');
        },
      },
    );
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-[720px] flex-col p-6 pb-[max(24px,env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <Button variant="surface" size="circle" asChild>
          <Link to={`/plan/${weekStart}`} aria-label="Back to the plan">
            <X />
          </Link>
        </Button>
        <h1 className="truncate text-eyebrow text-muted">Add to {where}</h1>
        <Button
          variant="surface"
          size="circle"
          aria-label="Search"
          aria-pressed={searchOpen}
          onClick={() => {
            if (searchOpen && state.q) update({ q: '' }, true);
            setSearchOpen(!searchOpen);
          }}
        >
          {searchOpen ? <X /> : <Search />}
        </Button>
      </header>

      <div className="mt-5 flex flex-col">
        <LibraryBrowser
          searchOpen={searchOpen}
          showHeading={false}
          renderCard={(recipe, thumb) => (
            <div className="relative">
              <button
                type="button"
                onClick={() => add(recipe)}
                className={`${cardClass(recipe)} w-full text-left`}
              >
                <RecipeCardBody
                  recipe={recipe}
                  thumb={thumb}
                  corner={<span className="size-12" />}
                />
              </button>
              <Link
                to={`/recipes/${recipe.id}?week=${weekStart}&day=${dayParam}`}
                aria-label={`Open ${recipe.title}`}
                className="absolute right-2 bottom-2 grid size-12 place-items-center rounded-full bg-surface/70"
              >
                <Eye className="size-5" />
              </Link>
            </div>
          )}
        />
      </div>
    </div>
  );
}
