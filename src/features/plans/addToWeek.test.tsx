// The plan must be up to date the moment "Add to this week" puts the user
// back on it (P2-03 picker mode: PlanPage "+" -> library -> recipe -> Add ->
// back to /plan/:weekStart).
//
// Note how this asserts: it reads the plan the instant the screen returns,
// rather than waiting for the row to turn up. A waitFor here would poll for
// seconds and pass against the bug this covers - an invalidation that only
// marks the unmounted plan query stale, so the screen comes back showing the
// pre-add cache until a refetch lands.
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import { usePlan } from './api';
import { useAddToWeek } from '@/features/recipes/detailApi';

const WEEK = '2026-09-13';

const db = vi.hoisted(() => ({
  recipes: [] as { id: string; day: number; title: string }[],
  /** Every read waits a tick, so a refetch cannot resolve within the render. */
  latency: 20,
}));

function planRow() {
  return {
    id: 'p1',
    week_start: WEEK,
    status: 'active',
    // Set, so the write path also runs regenerateIfGenerated (4.7).
    generated_at: '2026-09-13T00:00:00Z',
    days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, has_meal: true, note: null })),
    recipes: db.recipes.map((r, position) => ({
      id: r.id,
      recipe_id: r.id,
      version_id: `${r.id}-v`,
      servings_multiplier: 1,
      day: r.day,
      position,
      recipe: {
        id: r.id,
        tint: 0,
        rating: null,
        versions: [
          {
            id: `${r.id}-v`,
            kind: 'original',
            scope: 'household',
            scope_user_id: null,
            title: r.title,
            servings: 4,
            updated_at: '2026-01-01',
          },
        ],
      },
    })),
  };
}

/** Chainable stand-in for the postgrest builder: every method returns itself. */
function builder(read: () => unknown): Record<string, unknown> {
  const target: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) =>
      new Promise((r) => setTimeout(r, db.latency))
        .then(() => ({ data: read(), error: null }))
        .then(resolve),
  };
  return new Proxy(target, {
    get: (t, prop) => (prop in t ? t[prop as string] : () => builder(read)),
  });
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'plans') return builder(() => planRow());
      if (table === 'plan_recipes') return builder(() => ({ plan_id: 'p1' }));
      if (table === 'stores') return builder(() => ({ id: 's1' }));
      return builder(() => []);
    },
    rpc: (fn: string) => {
      if (fn === 'add_recipe_to_week') {
        db.recipes = [...db.recipes, { id: 'added', day: 1, title: 'Newly Added' }];
        return Promise.resolve({ data: 'added', error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
  },
}));

function PlanScreen() {
  const plan = usePlan('h1', WEEK);
  return (
    <ul data-testid="plan">
      {(plan.data?.recipes ?? []).map((r) => (
        <li key={r.id}>{r.recipe.versions[0]!.title}</li>
      ))}
    </ul>
  );
}

/** What RecipeDetailPage does in picker mode: add, then go back to the plan. */
function DetailScreen() {
  const addToWeek = useAddToWeek();
  const navigate = useNavigate();
  return (
    <button
      onClick={() =>
        addToWeek.mutate(
          { recipeId: 'added', versionId: 'added-v', weekStart: WEEK, multiplier: 1, day: 1 },
          { onSuccess: () => navigate(`/plan/${WEEK}`) },
        )
      }
    >
      Add
    </button>
  );
}

function PlanWithPicker() {
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => navigate(`/recipes/r1?week=${WEEK}&day=1`)}>+</button>
      <PlanScreen />
    </>
  );
}

beforeEach(() => {
  db.recipes = [{ id: 'chili', day: 2, title: 'Existing Chili' }];
});

test('the plan shows the new recipe as soon as picker mode returns to it', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/plan/${WEEK}`]}>
        <Routes>
          <Route path="/plan/:weekStart" element={<PlanWithPicker />} />
          <Route path="/recipes/:id" element={<DetailScreen />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  // The plan is cached before leaving it, which is what goes stale.
  await screen.findByText('Existing Chili');
  screen.getByText('+').click();

  (await screen.findByText('Add')).click();

  const plan = await screen.findByTestId('plan', {}, { timeout: 5000 });
  expect(plan.textContent).toBe('Existing ChiliNewly Added');
});
