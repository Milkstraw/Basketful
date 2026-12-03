// Shopping mode (spec 4.8, screen 7): store tabs, aisle cards, staples
// summary, quick-add, and the long-press sheet whose category and store
// pickers write back to the catalog through the `set_item_placement` RPC.
// Quick-add files by the catalog, and an item it does not know gets a
// "Pick aisle" chip that teaches it (#73). Check-offs, the other phone's
// changes and aisles that fold away are #144 (docs/specs/144-live-list-motion.md).
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Home,
  Link2,
  MoreVertical,
  Package,
  Plus,
  ShoppingBasket,
  Trash2,
} from 'lucide-react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { useIsLiveScreen } from '@/app/PageTransition';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/EmptyState';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold, useSession } from '@/features/auth/AuthProvider';
import { usePlanDefaults } from '@/features/recipes/detailApi';
import { reportError } from '@/lib/report';
import { weekStart as weekStartOf } from '@/lib/servings';
import type { UnitSystem } from '@/lib/units';
import { cn } from '@/lib/utils';
import { usePlan } from './api';
import { FinishShoppingDialog } from './FinishShoppingDialog';
import { aisleKey, aisleSummary, badgeCount } from './listMotion';
import { markOwn, useListMotion, useRowMoves, type RowFx } from './useListMotion';
import {
  DEFAULT_AISLE_ORDER,
  aisleGroups,
  catalogKey,
  catalogLookup,
  itemQuantity,
  needsAisle,
  quickAddPlacement,
  staples as staplesOf,
  storeCounts,
  type CatalogLookup,
  type ShopItem,
} from './shop';
import {
  useCatalogLookup,
  useDeleteItem,
  useMemberNames,
  usePlanItems,
  usePlanItemsRealtime,
  useQuickAddItem,
  useRestoreItem,
  useSetItemPlacement,
  useStores,
  useToggleChecked,
  useToggleSkipped,
  useUpdateItemQuantity,
  type Store,
} from './shopApi';
import { activeWeekStart, addDays, isDateString, weekRangeLabel } from './weeks';

const lastTabKey = (householdId: string) => `basketful:shop-tab:${householdId}`;
// Until the catalog loads, quick-add still merges by name and files under Other.
const NO_CATALOG = catalogLookup([]);

/** /shop opens this week's list (spec 12 nav). Spec: docs/specs/FIX-open-on-current-week.md. */
export function ShopRedirect() {
  const household = useHousehold();
  const defaults = usePlanDefaults(household.data?.household_id);
  if (defaults.isError) {
    return <Navigate to={`/plan/${weekStartOf(new Date(), 0)}/shop`} replace />;
  }
  if (!defaults.data) return <ShopSkeleton />;
  const week = activeWeekStart(new Date(), defaults.data.weekStartDow);
  return <Navigate to={`/plan/${week}/shop`} replace />;
}

function ShopSkeleton() {
  return (
    <>
      <TopBar />
      <div className="my-5 flex flex-col gap-2" aria-label="Loading list">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-9 w-3/4" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-[120px] rounded-card" />
        ))}
      </div>
    </>
  );
}

/** A long-press (or focus + hold) opens the sheet; a quick tap still toggles checked. */
function useLongPress(onLongPress: () => void, ms = 500) {
  const timer = useRef<number | undefined>(undefined);
  const firing = useRef(false);
  const start = () => {
    firing.current = false;
    timer.current = window.setTimeout(() => {
      firing.current = true;
      onLongPress();
    }, ms);
  };
  const cancel = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: start,
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.SyntheticEvent) => e.preventDefault(),
    onClickCapture: (e: React.SyntheticEvent) => {
      if (firing.current) {
        e.preventDefault();
        e.stopPropagation();
        firing.current = false;
      }
    },
  };
}

function Chip({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-12 shrink-0 items-center rounded-[22px] px-4 text-[14px] font-medium whitespace-nowrap',
        active ? 'bg-ink text-surface' : 'bg-bg-top text-ink',
      )}
    >
      {children}
    </button>
  );
}

function ItemRow({
  item,
  planId,
  onOpenSheet,
  onPickAisle,
  sourcesHref,
  system,
  fx,
}: {
  item: ShopItem;
  planId: string;
  /** What the row is showing on top of its own state (#144). */
  fx?: RowFx;
  onOpenSheet: () => void;
  /** Set when the catalog does not know the item: shows the "Pick aisle" chip (#73). */
  onPickAisle?: () => void;
  system: UnitSystem;
  sourcesHref: string | null;
}) {
  const toggleChecked = useToggleChecked(planId);
  const longPress = useLongPress(onOpenSheet);
  // A write that fails is put back by this phone, not the other one (#144).
  const toggle = () =>
    toggleChecked.mutate(
      { id: item.id, value: !item.is_checked },
      { onError: () => markOwn(item.id) },
    );
  // The pop and the tick play for a row ticked while it is on screen, by
  // either phone, and never for one that was already ticked when it mounted.
  const [was, setWas] = useState(item.is_checked);
  const [ticked, setTicked] = useState(false);
  if (was !== item.is_checked) {
    setWas(item.is_checked);
    setTicked(item.is_checked);
  }

  return (
    <div
      data-row-id={item.id}
      data-wash={fx?.wash}
      data-lift={fx?.lift ? '' : undefined}
      data-ticked={ticked ? '' : undefined}
      // Once drawn, the mark comes off: React moves the row's node when it is
      // carried to its slot, and a moved node would play the pop again.
      onAnimationEnd={(e) => e.animationName === 'list-tick' && setTicked(false)}
      className={cn(
        'list-row flex min-h-13 items-center gap-3.5 py-1.5',
        item.is_skipped && 'opacity-50',
      )}
      {...longPress}
    >
      <Checkbox
        checked={item.is_checked}
        onCheckedChange={toggle}
        aria-label={`Mark ${item.name} bought`}
        className="shrink-0"
      />
      <div className="flex min-w-0 grow flex-col gap-0.5" onClick={toggle}>
        <span
          className={cn(
            'flex items-center gap-2 text-row font-medium',
            item.is_checked && 'text-muted',
          )}
        >
          <span className="list-strike truncate" data-checked={item.is_checked ? '' : undefined}>
            {item.name}
          </span>
          {fx?.initial && (
            <span
              aria-hidden="true"
              className="list-initial grid size-5 shrink-0 place-items-center rounded-full bg-surface text-[11px] font-bold text-ink"
            >
              {fx.initial}
            </span>
          )}
          {sourcesHref && (
            <Link
              to={sourcesHref}
              aria-label={`Recipes using ${item.name}`}
              onClick={(e) => e.stopPropagation()}
              className="shrink-0 text-muted"
            >
              <Link2 className="size-[15px]" />
            </Link>
          )}
        </span>
        {/* Wraps (#110): a hint that does not fit beside the badge takes a line
            of its own rather than shrinking to one word per line. */}
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {item.is_optional && !item.is_checked && <Badge variant="optional">optional</Badge>}
          {item.is_staple && (
            <Badge variant="pantry">
              <Package /> check pantry
            </Badge>
          )}
          {item.is_skipped && (
            <span className="inline-flex items-center gap-1 text-meta text-muted">
              <Home className="size-3.5" /> skipped
            </span>
          )}
          {item.purchase_display && !item.is_checked && (
            <span className="text-meta text-muted">
              {/* Breaks between its phrases ("¼ gallon," / "buy 1 half gallon"), and
                  inside one only when the phrase alone is wider than the column. */}
              {item.purchase_display.split(', ').map((phrase, i, all) => (
                <Fragment key={i}>
                  {i > 0 && ' '}
                  <span className="inline-block">
                    {phrase}
                    {i < all.length - 1 && ','}
                  </span>
                </Fragment>
              ))}
            </span>
          )}
        </span>
        {onPickAisle && !item.is_checked && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPickAisle();
            }}
            className="inline-flex min-h-12 w-fit items-center rounded-pill bg-surface px-4 text-[14px] font-medium text-ink"
          >
            Pick aisle
          </button>
        )}
      </div>
      <span
        onClick={toggle}
        className={cn(
          'shrink-0 text-[16px] font-semibold tabular-nums',
          item.is_checked && 'text-muted line-through',
        )}
      >
        {itemQuantity(item, system)}
      </span>
      <button
        type="button"
        aria-label={`${item.name} options`}
        onClick={onOpenSheet}
        className="grid size-11 shrink-0 place-items-center text-ink/40"
      >
        <MoreVertical className="size-4" />
      </button>
    </div>
  );
}

function ItemSheet({
  item,
  stores,
  planId,
  system,
  lookup,
  onClose,
  onOwnWrite,
}: {
  item: ShopItem | null;
  stores: Store[];
  planId: string;
  system: UnitSystem;
  lookup: CatalogLookup | undefined;
  onClose: () => void;
  /** A row about to come back by refetch that is this phone's doing (#144). */
  onOwnWrite: (id: string) => void;
}) {
  // Local overrides, null until touched; the parent remounts this (key={editing?.id})
  // whenever the open item changes, so these never need resetting from an effect.
  const [quantity, setQuantity] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<string | null>(null);
  const updateQuantity = useUpdateItemQuantity(planId);
  const setPlacement = useSetItemPlacement(planId);
  const toggleSkipped = useToggleSkipped(planId);
  const deleteItem = useDeleteItem(planId);
  const restoreItem = useRestoreItem(planId);
  const [saving, setSaving] = useState(false);

  if (!item) return null;
  const shown = itemQuantity(item, system) ?? '';
  const quantityValue = quantity ?? shown;
  const categoryValue = category ?? item.category;
  const storeIdValue = storeId ?? item.store_id ?? '';

  const fail = (message: string) => (error: Error) => {
    reportError(error, { action: 'edit plan item' });
    toast.error(message);
  };

  const save = async () => {
    setSaving(true);
    try {
      const tasks: Promise<unknown>[] = [];
      if (quantity !== null && quantityValue !== shown) {
        tasks.push(
          updateQuantity.mutateAsync({ id: item.id, quantityDisplay: quantityValue || null }),
        );
      }
      if (categoryValue !== item.category || storeIdValue !== item.store_id) {
        tasks.push(
          setPlacement.mutateAsync({
            id: item.id,
            category: categoryValue,
            storeId: storeIdValue,
            // A recipe item's name is already its key; a typed one is not (#73).
            catalogName: item.is_manual ? catalogKey(item.name, lookup ?? NO_CATALOG) : undefined,
          }),
        );
      }
      await Promise.all(tasks);
      onClose();
    } catch (error) {
      fail('Could not save. Try again.')(error as Error);
    } finally {
      setSaving(false);
    }
  };

  const skip = () =>
    toggleSkipped.mutate(
      { id: item.id, value: !item.is_skipped },
      { onSuccess: onClose, onError: fail('Could not skip. Try again.') },
    );

  const remove = () =>
    deleteItem.mutate(item.id, {
      onSuccess: () => {
        onClose();
        toast(`Removed ${item.name}`, {
          duration: 5000,
          action: {
            label: 'Undo',
            onClick: () => {
              onOwnWrite(item.id);
              restoreItem.mutate(item);
            },
          },
        });
      },
      onError: fail('Could not remove the item. Try again.'),
    });

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>{item.name}</SheetTitle>
          <SheetDescription>Quantity, category, and store</SheetDescription>
        </SheetHeader>
        <Input
          aria-label="Quantity"
          placeholder="No amount"
          value={quantityValue}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <div className="flex flex-col gap-1.5">
          <p className="text-[13px] font-semibold tracking-[0.6px] text-muted uppercase">
            Category
          </p>
          <div className="flex flex-wrap gap-1.5">
            {DEFAULT_AISLE_ORDER.map((c) => (
              <Chip key={c} active={c === categoryValue} onClick={() => setCategory(c)}>
                {c}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <p className="text-[13px] font-semibold tracking-[0.6px] text-muted uppercase">Store</p>
          <div className="flex flex-wrap gap-1.5">
            {stores.map((s) => (
              <Chip key={s.id} active={s.id === storeIdValue} onClick={() => setStoreId(s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="surface"
            onClick={skip}
            disabled={toggleSkipped.isPending}
            className="grow"
          >
            {item.is_skipped ? 'Add back' : 'Skip · already have it'}
          </Button>
          <Button
            variant="surface"
            size="circle"
            aria-label={`Delete ${item.name}`}
            onClick={remove}
            disabled={deleteItem.isPending}
            className="text-danger"
          >
            <Trash2 />
          </Button>
        </div>
        <Button onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </SheetContent>
    </Sheet>
  );
}

/**
 * The "Pick aisle" sheet (#73): one tap on an aisle files the item there and
 * teaches the catalog, so the next quick-add of the name lands there itself.
 */
function AisleSheet({
  item,
  planId,
  lookup,
  onClose,
}: {
  item: ShopItem | null;
  planId: string;
  lookup: CatalogLookup;
  onClose: () => void;
}) {
  const setPlacement = useSetItemPlacement(planId);
  if (!item) return null;
  const pick = (category: string) => {
    // One pick per open sheet: a second tap while the first is saving would race it.
    if (setPlacement.isPending) return;
    setPlacement.mutate(
      {
        id: item.id,
        category,
        storeId: item.store_id!,
        catalogName: catalogKey(item.name, lookup),
      },
      {
        onSuccess: onClose,
        onError: (error) => {
          reportError(error, { action: 'pick aisle' });
          toast.error('Could not save. Try again.');
        },
      },
    );
  };
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="max-h-[90dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>Which aisle is {item.name} in?</SheetTitle>
          <SheetDescription>Next time it goes there by itself.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-wrap gap-1.5">
          {DEFAULT_AISLE_ORDER.map((c) => (
            <Chip key={c} active={c === item.category} onClick={() => pick(c)}>
              {c}
            </Chip>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function QuickAdd({
  store,
  householdId,
  week,
  items,
  lookup,
  onOwnWrite,
}: {
  store: Store;
  householdId: string | undefined;
  week: string;
  items: ShopItem[];
  lookup: CatalogLookup;
  /** A row this add is about to un-tick, so it is not taken for the partner's (#144). */
  onOwnWrite: (id: string | null | undefined) => void;
}) {
  const [text, setText] = useState('');
  const add = useQuickAddItem();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const placement = quickAddPlacement(text, items, store.id, lookup);
    onOwnWrite(placement.mergeItemId);
    add.mutate(
      { householdId, week, storeId: store.id, ...placement },
      { onError: () => toast.error('Could not add that item. Try again.') },
    );
    setText('');
  };
  return (
    <form
      onSubmit={submit}
      className="flex items-center gap-2.5 rounded-pill bg-blush py-1.5 pr-1.5 pl-[18px]"
    >
      <Input
        aria-label={`Add something to ${store.name}`}
        placeholder={`Add something to ${store.name}…`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-9 grow bg-transparent p-0 placeholder:text-muted"
      />
      <button
        type="submit"
        aria-label="Add item"
        className="grid size-9 shrink-0 place-items-center rounded-full bg-surface"
      >
        <Plus className="size-[18px]" />
      </button>
    </form>
  );
}

/**
 * One aisle (#144): a header that folds the rows away, and the rows, which
 * are carried between slots rather than jumping. Folded, the header says how
 * many are left and flags anything that has needed buying since.
 */
function AisleCard({
  category,
  tint,
  rows,
  folded,
  onToggle,
  children,
}: {
  category: string;
  tint: string;
  rows: ShopItem[];
  /** The ids that were to buy when it was folded; undefined while it is open. */
  folded: string[] | undefined;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  useRowMoves(
    list,
    rows.map((item) => item.id),
  );
  const flagged = folded ? badgeCount(folded, rows) : 0;
  return (
    <div
      data-aisle={category}
      data-aisle-folded={folded ? '' : undefined}
      className={cn('flex flex-col rounded-card px-4.5 pt-1 pb-1.5', tint)}
    >
      <button
        type="button"
        aria-expanded={!folded}
        onClick={onToggle}
        className="flex min-h-12 w-full items-center gap-2 text-left text-[13px] font-semibold text-ink/60"
      >
        <span className="tracking-[0.6px] uppercase">{category}</span>
        {folded && <span className="font-medium">· {aisleSummary(rows)}</span>}
        {flagged > 0 && (
          <span className="grid h-6 min-w-6 place-items-center rounded-pill bg-surface px-1.5 text-[13px] font-bold text-ink ring-2 ring-olive">
            <span aria-hidden="true">{flagged}</span>
            <span className="sr-only">
              {flagged} new {flagged === 1 ? 'item' : 'items'}
            </span>
          </span>
        )}
        <ChevronDown
          className={cn('ml-auto size-4 transition-transform', !folded && 'rotate-180')}
        />
      </button>
      <div className="aisle-fold" data-folded={folded ? '' : undefined}>
        <div ref={list} className="relative flex flex-col divide-y divide-ink/8">
          {children}
        </div>
      </div>
    </div>
  );
}

function StaplesSummary({
  items,
  storeId,
  planId,
  open,
  onToggle,
  onOpenSheet,
  sourcesHref,
  system,
}: {
  items: ShopItem[];
  storeId: string;
  planId: string;
  open: boolean;
  onToggle: () => void;
  onOpenSheet: (item: ShopItem) => void;
  sourcesHref: (item: ShopItem) => string | null;
  system: UnitSystem;
}) {
  const list = staplesOf(items, storeId);
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-1 rounded-card bg-surface px-4 py-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-12 items-center justify-between text-left text-[14px] font-semibold"
      >
        Staples · {list.length}
        <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="flex flex-col divide-y divide-ink/8">
          {list.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              planId={planId}
              onOpenSheet={() => onOpenSheet(item)}
              sourcesHref={sourcesHref(item)}
              system={system}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ShoppingPage() {
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const household = useHousehold();
  const householdId = household.data?.household_id;
  const me = useSession()?.user.id;
  const week = params.weekStart ?? '';
  const valid = isDateString(week);
  const plan = usePlan(valid ? householdId : undefined, week);
  const planId = plan.data?.id;
  // Realtime first: while its channel is down the items query polls instead.
  const syncDown = usePlanItemsRealtime(planId);
  const items = usePlanItems(planId, syncDown);
  const stores = useStores(householdId);
  const system = usePlanDefaults(householdId).data?.unitSystem ?? 'us';
  const catalog = useCatalogLookup(householdId);
  const [editing, setEditing] = useState<ShopItem | null>(null);
  const [picking, setPicking] = useState<ShopItem | null>(null);
  const [staplesOpen, setStaplesOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const storeParam = searchParams.get('store');
  const storeList = stores.data ?? [];
  const selected =
    storeList.find((s) => s.id === storeParam) ??
    storeList.find(
      (s) => s.id === (householdId && localStorage.getItem(lastTabKey(householdId))),
    ) ??
    storeList.find((s) => s.is_default) ??
    storeList[0];

  // #144: rows held in place after a tick, the other phone's changes, and
  // which aisles are folded away on this phone.
  const motion = useListMotion({
    planId,
    items: items.data,
    me,
    names: useMemberNames(householdId).data,
    aisles: (sortChecked) =>
      selected
        ? aisleGroups(items.data ?? [], selected.id, selected.aisle_order, sortChecked).map(
            (group) => ({ ...group, key: aisleKey(selected.id, group.category) }),
          )
        : [],
  });

  // Only while this list is where the history is. A list on its way out is
  // still mounted, and its stores can arrive mid-exit or in the moment after
  // a tap: a replace from here resolves against this list's path, so it would
  // overwrite the tab just tapped and land the reader back on the list.
  const isLive = useIsLiveScreen();
  useEffect(() => {
    if (selected && storeParam !== selected.id && isLive()) {
      setSearchParams({ store: selected.id }, { replace: true });
    }
  }, [selected, storeParam, setSearchParams, isLive]);

  useEffect(() => {
    if (selected && householdId) localStorage.setItem(lastTabKey(householdId), selected.id);
  }, [selected, householdId]);

  if (!valid) return <Navigate to="/plan" replace />;
  // items only fetches once a plan exists; a week with no plan yet is not "still loading".
  const itemsLoading = !!planId && items.isPending;
  if (household.isPending || plan.isPending || stores.isPending || itemsLoading) {
    return <ShopSkeleton />;
  }

  const allItems = items.data ?? [];
  const totalRemaining = allItems.filter((i) => !i.is_checked && !i.is_skipped).length;
  const listEmpty = !allItems.length && !items.isError;
  const sourcesHref = (item: ShopItem) =>
    item.sources.length ? `/plan/${week}/shop/item/${item.id}` : null;

  return (
    <>
      <TopBar
        actions={
          <>
            <Button
              variant="surface"
              size="circle"
              aria-label="Previous week"
              onClick={() => navigate(`/plan/${addDays(week, -7)}/shop`)}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="surface"
              size="circle"
              aria-label="Next week"
              onClick={() => navigate(`/plan/${addDays(week, 7)}/shop`)}
            >
              <ChevronRight />
            </Button>
            <Button
              variant="surface"
              size="circle"
              aria-label="Back to plan"
              onClick={() => navigate(`/plan/${week}`)}
            >
              <CalendarDays />
            </Button>
          </>
        }
      />

      {/*
        Spec 12 / the Shop mockup: one column, 20 px between the header, the
        store tabs, the quick-add and the aisle stack. These used to be loose
        siblings with margins on some and nothing on others, so the tab row sat
        flush against the card above it. `data-motion-group` keeps them seven
        things rising rather than one block (P4-03).
      */}
      <div className="flex flex-col gap-5" data-motion-group>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-eyebrow text-muted">Shopping · {weekRangeLabel(week)}</p>
            {motion.groups.length > 0 && (
              <button
                type="button"
                onClick={motion.toggleAll}
                className="-my-3.5 min-h-12 shrink-0 text-[14px] font-semibold text-olive-ink"
              >
                {motion.allFolded ? 'Open all' : 'Minimize all'}
              </button>
            )}
          </div>
          <h1 className="text-heading">
            {totalRemaining} {totalRemaining === 1 ? 'thing' : 'things'}{' '}
            <b className="font-bold">to buy</b>
          </h1>
        </div>

        {items.isError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-card bg-surface p-4 text-row"
          >
            The list could not be loaded.
            <Button size="sm" variant="surface" onClick={() => items.refetch()}>
              Retry
            </Button>
          </div>
        )}

        {!!storeList.length && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {storeList.map((s) => {
              const counts = storeCounts(allItems, s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={s.id === selected?.id}
                  onClick={() => setSearchParams({ store: s.id })}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-[22px] px-4 py-2.5 text-[14px] font-semibold whitespace-nowrap',
                    s.id === selected?.id ? 'bg-ink text-surface' : 'bg-surface text-ink',
                  )}
                >
                  {s.name}
                  <span
                    className={cn(
                      'font-medium',
                      s.id === selected?.id ? 'opacity-60' : 'text-muted',
                    )}
                  >
                    {counts.remaining} of {counts.total}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {selected && (
          <div className="flex flex-col gap-3" data-motion-group>
            <QuickAdd
              store={selected}
              householdId={householdId}
              week={week}
              items={allItems}
              lookup={catalog.data ?? NO_CATALOG}
              onOwnWrite={motion.markOwn}
            />

            {/*
            A week with no list at all said so twice: once for the week and
            once for the open store. The week's own empty state is the one that
            says what to do about it.
          */}
            {listEmpty ? (
              <EmptyState
                icon={<ShoppingBasket />}
                action={
                  <Button variant="surface" onClick={() => navigate(`/plan/${week}`)}>
                    Go to the plan
                  </Button>
                }
              >
                Nothing to buy yet. Generate a list from the plan.
              </EmptyState>
            ) : !storeCounts(allItems, selected.id).total ? (
              <EmptyState icon={<ShoppingBasket />}>
                Nothing on the list for {selected.name} yet.
              </EmptyState>
            ) : (
              <>
                <StaplesSummary
                  items={allItems}
                  storeId={selected.id}
                  planId={planId!}
                  open={staplesOpen}
                  onToggle={() => setStaplesOpen((o) => !o)}
                  onOpenSheet={setEditing}
                  sourcesHref={sourcesHref}
                  system={system}
                />
                <div className="flex flex-col gap-3 pb-6" data-motion-group>
                  {motion.groups.map((group) => (
                    <AisleCard
                      key={group.category}
                      category={group.category}
                      tint={group.tint}
                      rows={group.items}
                      folded={motion.folded[group.key]}
                      onToggle={() => motion.toggleAisle(group)}
                    >
                      {group.items.map((item) => (
                        <ItemRow
                          key={item.id}
                          item={item}
                          planId={planId!}
                          fx={motion.fx[item.id]}
                          onOpenSheet={() => setEditing(item)}
                          onPickAisle={
                            catalog.data && needsAisle(item, catalog.data)
                              ? () => setPicking(item)
                              : undefined
                          }
                          sourcesHref={sourcesHref(item)}
                          system={system}
                        />
                      ))}
                    </AisleCard>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* #133: shopping ends here, on the list; cooking ends on the plan. */}
        {plan.data?.generated_at && plan.data.status !== 'done' && (
          <Button variant="surface" className="mb-6 h-12 w-full" onClick={() => setFinishing(true)}>
            <CalendarCheck /> Finish shopping
          </Button>
        )}
        {plan.data?.status === 'done' && (
          <p className="mb-6 text-center text-[13px] text-muted">Shopping is done.</p>
        )}

        {/* No stores configured at all: the week's empty state still has to land. */}
        {!selected && listEmpty && (
          <EmptyState
            icon={<ShoppingBasket />}
            action={
              <Button variant="surface" onClick={() => navigate(`/plan/${week}`)}>
                Go to the plan
              </Button>
            }
          >
            Nothing to buy yet. Generate a list from the plan.
          </EmptyState>
        )}
      </div>

      <ItemSheet
        key={editing?.id}
        item={editing}
        stores={storeList}
        planId={planId ?? ''}
        system={system}
        lookup={catalog.data}
        onClose={() => setEditing(null)}
        onOwnWrite={motion.markOwn}
      />
      {planId && (
        <FinishShoppingDialog planId={planId} open={finishing} onOpenChange={setFinishing} />
      )}
      {catalog.data && (
        <AisleSheet
          key={picking?.id}
          item={picking}
          planId={planId ?? ''}
          lookup={catalog.data}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}
