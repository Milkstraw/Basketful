// #84: "Recipes to check" in Settings: saved recipes whose ingredients the steps
// never mention, or whose names carry parser leftovers, each linking to its edit
// screen. Closed to begin with and not fetched until opened, like the catalog.
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { ErrorCode } from '@/components/ErrorCode';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold, useSession } from '@/features/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { useCatalog } from './catalogApi';
import { recipesToCheck } from './recipesToCheck';
import { useRecipesForCheck } from './recipesToCheckApi';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function RecipesToCheckSection() {
  const household = useHousehold();
  const householdId = household.data?.household_id;
  const session = useSession();
  const [open, setOpen] = useState(false);
  const recipes = useRecipesForCheck(householdId, open);
  // The catalog changes what a step uses (aliases, Spices), so wait for it too.
  const catalog = useCatalog(householdId, open);
  const loading = recipes.isPending || (catalog.isPending && catalog.fetchStatus === 'fetching');
  // A catalog that failed to load costs only its aliases; it must not read as "nothing to check".
  const rows = recipes.data
    ? recipesToCheck(recipes.data, catalog.data ?? [], session?.user.id)
    : [];

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-12 w-full items-center justify-between gap-3 text-left"
        >
          <span className="flex flex-col gap-0.5">
            <span className="text-card-title">Recipes to check</span>
            <span className="text-meta text-muted">
              {!open || loading
                ? 'Ingredients no step mentions, or names that look wrong'
                : rows.length
                  ? count(rows.length, 'recipe', 'recipes')
                  : 'Nothing to check.'}
            </span>
          </span>
          <ChevronDown
            className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
          />
        </button>
      </h2>

      {open &&
        (recipes.isError ? (
          <div role="alert" className="flex flex-col items-start">
            <p className="text-row text-muted">Could not load the recipes. Try again later.</p>
            <ErrorCode code="E1717" />
          </div>
        ) : loading ? (
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-12 w-full rounded-tab" />
            <Skeleton className="h-12 w-full rounded-tab" />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-row text-muted">Nothing to check.</p>
        ) : (
          <>
            <p className="text-row text-muted">
              Each recipe has two or more ingredients that none of its steps mention, or an
              ingredient name with a leftover bracket or word from an import.
            </p>
            <ul aria-label="Recipes to check" className="flex flex-col gap-2">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link
                    to={`/recipes/${r.id}/edit?version=${r.versionId}`}
                    className="flex min-h-12 flex-col justify-center gap-0.5 rounded-tab bg-bg-top px-4 py-2"
                  >
                    <span className="text-row font-semibold">{r.title}</span>
                    <span className="text-meta text-muted">
                      {[
                        r.unmatched.length >= 2 && `${r.unmatched.length} not in any step`,
                        r.broken.length > 0 &&
                          count(r.broken.length, 'name looks broken', 'names look broken'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {r.lockedOriginal && (
                      <span className="text-meta text-muted">
                        Imported before a parser fix: edit and save as your version, or re-import
                        it.
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ))}
    </section>
  );
}
