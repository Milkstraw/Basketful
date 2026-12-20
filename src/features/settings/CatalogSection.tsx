// P3-02: ingredient catalog + staples (spec 4.7, 7 Settings "staples list,
// catalog editor"). One list backs both: a staple is a catalog row with
// is_staple set, so a filter chip covers the "staples list" bullet instead
// of a second, near-identical screen.
import { useState } from 'react';
import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { toastError } from '@/components/toastError';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold } from '@/features/auth/AuthProvider';
import type { ErrorCode } from '@/lib/errorCodes';
import { cn } from '@/lib/utils';
import { CatalogItemSheet } from './CatalogItemSheet';
import {
  useAddCatalogItem,
  useCatalog,
  useDeleteCatalogItem,
  useRestoreCatalogItem,
  useUpdateCatalogItem,
  type CatalogItem,
} from './catalogApi';
import { useStores } from './storesApi';

export function CatalogSection() {
  const household = useHousehold();
  const householdId = household.data?.household_id;
  // Closed to begin with: the catalog grows a row per ingredient the household
  // ever buys, and open it made every other setting a long scroll away. It is
  // also not fetched until it is opened, so Settings costs one query less.
  const [open, setOpen] = useState(false);
  const catalog = useCatalog(householdId, open);
  const stores = useStores(householdId);
  const addItem = useAddCatalogItem(householdId);
  const updateItem = useUpdateCatalogItem(householdId);
  const deleteItem = useDeleteCatalogItem(householdId);
  const restoreItem = useRestoreCatalogItem(householdId);

  const [name, setName] = useState('');
  const [staplesOnly, setStaplesOnly] = useState(false);
  const [editing, setEditing] = useState<CatalogItem | null>(null);

  const fail = (code: ErrorCode, message: string) => (error: unknown) =>
    toastError(code, message, error, { action: 'edit catalog' });

  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    addItem.mutate(trimmed, {
      onError: fail('E1703', 'Could not add that ingredient. Try again.'),
      onSuccess: () => setName(''),
    });
  };

  const remove = (item: CatalogItem) =>
    deleteItem.mutate(item.id, {
      onError: fail('E1704', 'Could not remove that ingredient. Try again.'),
      onSuccess: () => {
        toast(`Removed ${item.canonical_name}`, {
          duration: 5000,
          action: { label: 'Undo', onClick: () => restoreItem.mutate(item) },
        });
      },
    });

  const all = catalog.data ?? [];
  const list = all.filter((i) => !staplesOnly || i.is_staple);
  const staples = all.filter((i) => i.is_staple).length;
  // Nothing is known about the catalog until it is opened, so the closed row
  // says what the button does rather than a count it would have to fetch for.
  const summary = !open
    ? 'Aliases, aisle, store, and purchase unit'
    : catalog.isPending
      ? 'Loading…'
      : `${all.length} ${all.length === 1 ? 'ingredient' : 'ingredients'} · ${staples} ${
          staples === 1 ? 'staple' : 'staples'
        }`;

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
            <span className="text-card-title">Ingredient catalog</span>
            <span className="text-meta text-muted">{summary}</span>
          </span>
          <ChevronDown
            className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
          />
        </button>
      </h2>

      {open && (
        <>
          <p className="text-row text-muted">
            Aliases, aisle, store, and purchase unit for each ingredient. Staples always stay on the
            list as a reminder to check the pantry.
          </p>
          <div
            role="radiogroup"
            aria-label="Filter"
            className="flex gap-1.5 self-start rounded-full bg-bg-top p-[5px]"
          >
            {(
              [
                [false, 'All'],
                [true, 'Staples'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={staplesOnly === value}
                onClick={() => setStaplesOnly(value)}
                className={cn(
                  'min-h-12 rounded-full px-[18px] text-[14px] font-medium',
                  staplesOnly === value ? 'bg-ink text-surface' : 'text-muted',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {catalog.isPending ? (
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-12 w-full rounded-tab" />
              <Skeleton className="h-12 w-full rounded-tab" />
            </div>
          ) : list.length === 0 ? (
            <p className="text-body text-muted">
              {staplesOnly ? 'No staples yet.' : 'No ingredients yet.'}
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {/* min-w-0 all the way down, or the row keeps its min-content width and
              pushes the edit and delete buttons outside the pill; the metadata
              wraps under a long name rather than truncating it to nothing. */}
              {list.map((item) => (
                <li
                  key={item.id}
                  className="flex min-h-12 min-w-0 items-center gap-2 rounded-tab bg-bg-top pr-1 pl-4"
                >
                  <button
                    type="button"
                    onClick={() => setEditing(item)}
                    className="flex min-h-12 min-w-0 grow flex-wrap items-center gap-x-2 gap-y-0.5 overflow-hidden py-1.5 text-left"
                  >
                    <span className="max-w-full truncate text-row text-ink">
                      {item.canonical_name}
                    </span>
                    <span className="flex max-w-full min-w-0 items-center gap-2">
                      <span className="truncate text-meta text-muted">{item.category}</span>
                      {item.is_staple && <Badge variant="pantry">staple</Badge>}
                      {item.is_liquid && <Badge variant="pantry">liquid</Badge>}
                    </span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="circle"
                    aria-label={`Edit ${item.canonical_name}`}
                    onClick={() => setEditing(item)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="circle"
                    aria-label={`Delete ${item.canonical_name}`}
                    onClick={() => remove(item)}
                    className="text-danger"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={submitAdd} className="flex items-center gap-2">
            <Input
              aria-label="New ingredient name"
              placeholder="Add an ingredient…"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!householdId}
            />
            <Button
              type="submit"
              variant="surface"
              size="sm"
              disabled={!householdId || !name.trim() || addItem.isPending}
            >
              Add
            </Button>
          </form>
        </>
      )}

      <CatalogItemSheet
        key={editing?.id}
        item={editing}
        stores={stores.data ?? []}
        saving={updateItem.isPending}
        onClose={() => setEditing(null)}
        onSave={(edits) => {
          if (!editing) return;
          updateItem.mutate(
            { id: editing.id, edits },
            {
              onSuccess: () => setEditing(null),
              onError: fail('E1705', 'Could not save that ingredient. Try again.'),
            },
          );
        }}
      />
    </section>
  );
}
