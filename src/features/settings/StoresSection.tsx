// P3-02: stores (spec 4.8, 7 Settings "stores: add, rename, reorder, set
// default, per-store aisle order"). Renaming and aisle-order edits are
// single-row writes; reorder, default, and delete run through the RPCs in
// 0017_store_settings.sql (CLAUDE.md: anything touching more than one row).
import { useState } from 'react';
import { ChevronDown, ChevronUp, ListOrdered, MoreVertical, Star, Trash2 } from 'lucide-react';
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold } from '@/features/auth/AuthProvider';
import type { ErrorCode } from '@/lib/errorCodes';
import { planLimitMessage } from '@/lib/plan';
import { useHouseholdPlan } from './planApi';
import { AisleOrderSheet } from './AisleOrderSheet';
import {
  useAddStore,
  useDeleteStore,
  useMoveStore,
  useRenameStore,
  useSetDefaultStore,
  useStores,
  type Store,
} from './storesApi';

export function RenameDialog({
  store,
  onClose,
  onSave,
  saving,
}: {
  store: Store | null;
  onClose: () => void;
  onSave: (name: string) => void;
  saving: boolean;
}) {
  const [name, setName] = useState(store?.name ?? '');
  if (!store) return null;
  const value = name || store.name;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename store</DialogTitle>
        </DialogHeader>
        <Input
          aria-label="Store name"
          value={name || store.name}
          onChange={(e) => setName(e.target.value)}
          // Renaming is this dialog's only job, so it opens ready to type (#97).
          autoFocus
        />
        <DialogFooter>
          <Button variant="surface" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving || !value.trim()} onClick={() => onSave(value.trim())}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function StoresSection() {
  const household = useHousehold();
  const householdId = household.data?.household_id;
  const stores = useStores(householdId);
  const addStore = useAddStore(householdId, stores.data ?? []);
  const renameStore = useRenameStore(householdId);
  const moveStore = useMoveStore(householdId);
  const setDefaultStore = useSetDefaultStore(householdId);
  const deleteStore = useDeleteStore(householdId);
  const plan = useHouseholdPlan();
  // #146: counted from the list on screen, so it is right the moment a store is added.
  const storeLimit =
    plan.data?.plan === 'free' && (stores.data?.length ?? 0) >= plan.data.limits.stores
      ? plan.data.limits.stores
      : null;

  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<Store | null>(null);
  const [editingAislesId, setEditingAislesId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Store | null>(null);

  const fail = (code: ErrorCode, message: string) => (error: unknown) =>
    toastError(code, planLimitMessage(error) ?? message, error, { action: 'edit stores' });

  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    addStore.mutate(name, {
      onError: fail('E1706', 'Could not add that store. Try again.'),
      onSuccess: () => setNewName(''),
    });
  };

  const confirmDelete = () => {
    if (!deleting) return;
    deleteStore.mutate(deleting.id, {
      onSuccess: () => setDeleting(null),
      onError: (error) => {
        const onlyStore = (error as { code?: string }).code === '23514';
        fail(
          onlyStore ? 'E1707' : 'E1708',
          onlyStore
            ? 'Add another store before removing your only one.'
            : 'Could not delete that store. Try again.',
        )(error);
      },
    });
  };

  const list = stores.data ?? [];
  // Looked up by id from the live list, not the store object captured when the
  // sheet opened: after a swap, `useSetAisleOrder`'s onSettled refetches
  // `useStores`, and the sheet has to pick up that fresh aisle_order to show
  // the swap and allow another one, rather than replaying a stale order.
  const editingAisles = list.find((s) => s.id === editingAislesId) ?? null;

  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <h2 className="text-card-title">Stores</h2>
      {stores.isLoading ? (
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-12 w-full rounded-tab" />
          <Skeleton className="h-12 w-full rounded-tab" />
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {list.map((store, index) => (
            <li
              key={store.id}
              className="flex min-h-12 items-center gap-1 rounded-tab bg-bg-top pr-1 pl-4"
            >
              <span className="grow truncate text-row text-ink">{store.name}</span>
              {store.is_default && (
                <Star
                  className="size-4 shrink-0 fill-olive text-olive"
                  aria-label="Default store"
                />
              )}
              <div className="flex shrink-0 flex-col">
                <Button
                  type="button"
                  variant="ghost"
                  size="circle"
                  className="size-8"
                  aria-label={`Move ${store.name} up`}
                  disabled={index === 0 || moveStore.isPending}
                  onClick={() => moveStore.mutate({ id: store.id, direction: 'up' })}
                >
                  <ChevronUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="circle"
                  className="size-8"
                  aria-label={`Move ${store.name} down`}
                  disabled={index === list.length - 1 || moveStore.isPending}
                  onClick={() => moveStore.mutate({ id: store.id, direction: 'down' })}
                >
                  <ChevronDown className="size-4" />
                </Button>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="circle"
                    aria-label={`More for ${store.name}`}
                  >
                    <MoreVertical />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {!store.is_default && (
                    <DropdownMenuItem
                      onClick={() =>
                        setDefaultStore.mutate(store.id, {
                          onError: fail('E1709', 'Could not set the default store. Try again.'),
                        })
                      }
                    >
                      <Star /> Set as default
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setRenaming(store)}>Rename</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setEditingAislesId(store.id)}>
                    <ListOrdered /> Aisle order
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setDeleting(store)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      )}
      {storeLimit !== null ? (
        <p className="text-row text-muted">
          The free plan has {storeLimit} stores. Premium adds more; see Plan above.
        </p>
      ) : (
        <form onSubmit={submitAdd} className="flex items-center gap-2">
          <Input
            aria-label="New store name"
            placeholder="Add a store…"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            disabled={!householdId}
          />
          <Button
            type="submit"
            variant="surface"
            size="sm"
            disabled={!householdId || !newName.trim() || addStore.isPending}
          >
            Add
          </Button>
        </form>
      )}

      <RenameDialog
        store={renaming}
        saving={renameStore.isPending}
        onClose={() => setRenaming(null)}
        onSave={(name) =>
          renameStore.mutate(
            { id: renaming!.id, name },
            {
              onSuccess: () => setRenaming(null),
              onError: fail('E1710', 'Could not rename that store. Try again.'),
            },
          )
        }
      />

      <AisleOrderSheet
        store={editingAisles}
        householdId={householdId}
        onClose={() => setEditingAislesId(null)}
      />

      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {deleting?.name}?</DialogTitle>
            <DialogDescription>
              Catalog items and past lists that point at this store keep their history; new lists
              fall back to the default store.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="surface" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleteStore.isPending}>
              {deleteStore.isPending ? 'Deleting…' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
