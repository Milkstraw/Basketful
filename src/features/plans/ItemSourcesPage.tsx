// Item sources page (spec 4.8, screen 7a): every recipe line behind one
// grocery list row, each grouped under its recipe with a link to the
// version the plan actually uses.
import { ExternalLink, PackageSearch } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router';
import { TopBar } from '@/app/AppShell';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold } from '@/features/auth/AuthProvider';
import { usePlanDefaults } from '@/features/recipes/detailApi';
import { tint } from '@/features/recipes/tints';
import { usePlan } from './api';
import { groupSources, itemQuantity, sourceQuantity } from './shop';
import { usePlanItem } from './shopApi';
import { isDateString } from './weeks';

function ItemSkeleton() {
  return (
    <>
      <TopBar back />
      <div className="my-5 flex flex-col gap-2" aria-label="Loading item">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-9 w-3/4" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 2 }, (_, i) => (
          <Skeleton key={i} className="h-[110px] rounded-card" />
        ))}
      </div>
    </>
  );
}

export function ItemSourcesPage() {
  const params = useParams();
  const household = useHousehold();
  const householdId = household.data?.household_id;
  const week = params.weekStart ?? '';
  const valid = isDateString(week) && !!params.itemId;
  const plan = usePlan(valid ? householdId : undefined, week);
  const item = usePlanItem(plan.data?.id, valid ? params.itemId : undefined);
  const system = usePlanDefaults(householdId).data?.unitSystem ?? 'us';

  if (!valid) return <Navigate to="/plan" replace />;
  // item only fetches once a plan exists; a week with no plan yet is not "still loading".
  const itemLoading = !!plan.data?.id && item.isPending;
  if (household.isPending || plan.isPending || itemLoading) return <ItemSkeleton />;

  // A real fetch failure is not the same as "this item is gone" (below):
  // that empty state links away to the list, which would hide a retryable
  // error behind a dead end.
  if (plan.isError || item.isError) {
    return (
      <>
        <TopBar back />
        <div
          role="alert"
          className="my-5 flex items-center justify-between gap-3 rounded-card bg-surface p-4 text-row"
        >
          This item could not be loaded.
          <Button
            size="sm"
            variant="surface"
            onClick={() => (plan.isError ? plan.refetch() : item.refetch())}
          >
            Retry
          </Button>
        </div>
      </>
    );
  }

  if (!item.data) {
    return (
      <>
        <TopBar back />
        <div className="my-5">
          <EmptyState
            icon={<PackageSearch />}
            action={
              <Link to={`/plan/${week}/shop`} className="text-[14px] font-semibold text-olive-ink">
                Back to the list
              </Link>
            }
          >
            No longer on the list.
          </EmptyState>
        </div>
      </>
    );
  }

  const { data } = item;
  const groups = groupSources(data.sources);

  return (
    <>
      <TopBar back />
      <div className="my-5 flex flex-col gap-2">
        <p className="text-eyebrow text-muted">
          {[data.category, data.store?.name].filter(Boolean).join(' · ')}
        </p>
        <h1 className="text-heading">
          {data.name} {data.quantity_display && <>— {itemQuantity(data, system)}</>}
        </h1>
        {!!groups.length && (
          <p className="text-[14px] text-muted">
            Needed by {groups.length} {groups.length === 1 ? 'recipe' : 'recipes'} this week
          </p>
        )}
      </div>

      {!groups.length ? (
        <EmptyState icon={<PackageSearch />}>Added by hand, not from a recipe.</EmptyState>
      ) : (
        <div className="flex flex-col gap-3 pb-6">
          {groups.map((group, i) => {
            const t = tint(i);
            return (
              <div
                key={group.recipe_id}
                className={`flex flex-col gap-3 rounded-card p-[18px] ${t.card}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-card-title">{group.title}</p>
                  <Link
                    to={`/recipes/${group.recipe_id}?version=${group.version_id}`}
                    aria-label={`Open ${group.title}`}
                    className={`grid size-9 shrink-0 place-items-center rounded-full ${t.circle}`}
                  >
                    <ExternalLink className="size-[18px]" />
                  </Link>
                </div>
                <div className="flex flex-col gap-2 border-t border-ink/8 pt-2.5">
                  {group.entries.map((entry, j) => (
                    <div key={j} className="flex items-baseline gap-2.5">
                      <span className="text-[20px] font-bold tabular-nums">
                        {sourceQuantity(entry, system) ?? '—'}
                      </span>
                      <span className="text-[13px] text-ink/70">“{entry.raw_text}”</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
