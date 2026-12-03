// Shopping mode data (spec 4.8): the plan's items and stores, and the
// screen's writes. Category and store changes from the long-press sheet go
// through the RPC below so the catalog write-back lands in the same
// transaction as the item update (multi-table write, per CLAUDE.md).
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toastError } from '@/components/toastError';
import { supabase } from '@/lib/supabase';
import { randomId } from '@/lib/id';
import { reportError } from '@/lib/report';
import type { Json } from '@/types/database';
import { planKey } from './api';
import { catalogLookup, type CatalogLookup, type ShopItem } from './shop';

/**
 * In-flight toggle writes per item id, counted so overlapping taps on one
 * item keep it pending until the last settles (spec 4.8). While anything is
 * pending, realtime events and settle refetches are held back: a list-wide
 * refetch would overwrite optimistic values not yet committed. The last
 * settle refetches once, which also picks up anything the other phone did.
 */
export const pendingMutations = new Map<string, number>();

export function markPending(id: string) {
  pendingMutations.set(id, (pendingMutations.get(id) ?? 0) + 1);
}

export function releasePending(id: string) {
  const count = (pendingMutations.get(id) ?? 0) - 1;
  if (count > 0) pendingMutations.set(id, count);
  else pendingMutations.delete(id);
}

/**
 * A network failure (no response reached the server) carries status 0. postgrest-js
 * puts status on the response, not the error, so the toggle copies it onto what it throws.
 */
export function isNetworkError(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'status' in error && error.status === 0;
}

export const itemsKey = (planId: string | undefined) => ['plans', 'items', planId] as const;

/**
 * How often to refetch while the realtime channel is down. Long enough to be
 * cheap on a phone in a store, short enough that two people cannot get far
 * with different ideas of what is already in the basket.
 * ponytail: a fixed interval, only while degraded. If rejoining turns out to
 * be unreliable in the installed iOS app, the fix is an explicit rejoin on
 * visibilitychange (the freeze behind P6-03), not a shorter interval.
 */
const SYNC_DOWN_POLL_MS = 20_000;

async function fetchPlanItems(planId: string): Promise<ShopItem[]> {
  const { data, error } = await supabase
    .from('plan_items')
    .select(
      `id, store_id, name, quantity, unit, quantity_display, purchase_display, category,
       is_checked, is_skipped, is_manual, is_staple, is_liquid, is_optional, sources, position,
       added_by`,
    )
    .eq('plan_id', planId)
    // Quick-added rows all share position 0; without a tie-break Postgres
    // returns them in any order, and the list shuffles on a refetch (#144).
    .order('position')
    .order('created_at');
  if (error) throw error;
  return data as unknown as ShopItem[];
}

/**
 * The items of the plan. `syncDown` comes from usePlanItemsRealtime: while the
 * channel is down this polls, so a list that cannot hear the other phone is
 * stale for seconds rather than until something happens to refetch it. The
 * interval is a function so a tap pauses it — a poll landing between the
 * optimistic update and its commit would put the checkmark back.
 */
export function usePlanItems(planId: string | undefined, syncDown = false) {
  return useQuery({
    queryKey: itemsKey(planId),
    meta: { errorCode: 'E1601' },
    enabled: !!planId,
    refetchInterval: () => (syncDown && pendingMutations.size === 0 ? SYNC_DOWN_POLL_MS : false),
    queryFn: () => fetchPlanItems(planId!),
  });
}

/**
 * Subscribes to `plan_items` changes for the active plan (spec 4.8) so a
 * check from the other phone shows up here without a manual refresh. Events
 * that arrive while any write of ours is in flight are dropped; the last
 * settle refetches (see pendingMutations).
 *
 * Returns whether the channel is currently down, for usePlanItems to poll on.
 * A dropped socket used to be silent: `navigator.onLine` stays true when only
 * the websocket dies, so neither the offline banner nor react-query's reconnect
 * refetch noticed, and the list sat there looking synced. supabase-js rejoins
 * on its own, so every rejoin refetches to pick up what was missed.
 */
export function usePlanItemsRealtime(planId: string | undefined): boolean {
  const queryClient = useQueryClient();
  // Live only once the channel says so, so a channel that never opens polls
  // like one that dropped. The poll interval is longer than the time it takes
  // to join, so a healthy mount never actually fetches twice.
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!planId) return;
    // Live sync is a convenience: the list works without it, so a failure here
    // is reported and dropped rather than thrown. An effect that throws takes
    // the whole screen down to the error boundary, which is the last thing you
    // want mid-aisle.
    let cancelled = false;
    let joined = false;
    try {
      // Unique topic per mount: supabase.channel() hands back a same-named channel
      // that is still leaving after a quick remount, and subscribe() on it is a no-op.
      const channel = supabase
        .channel(`plan_items:${planId}:${randomId()}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'plan_items', filter: `plan_id=eq.${planId}` },
          () => {
            if (pendingMutations.size > 0) return;
            queryClient.invalidateQueries({ queryKey: itemsKey(planId) });
          },
        )
        .subscribe((status) => {
          // The old channel's CLOSED can arrive after the new one has joined.
          if (cancelled) return;
          if (status === 'SUBSCRIBED') {
            setLive(true);
            // A rejoin means events were missed while it was down. The first
            // join has nothing to catch up on: the query has just fetched.
            if (joined && pendingMutations.size === 0) {
              queryClient.invalidateQueries({ queryKey: itemsKey(planId) });
            }
            joined = true;
          } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setLive(false);
          }
        });
      return () => {
        cancelled = true;
        supabase.removeChannel(channel);
      };
    } catch (error) {
      // No setState here: `live` is already false, so the poll is already on.
      reportError(error, { scope: 'plan items realtime', planId });
    }
  }, [planId, queryClient]);
  return !live;
}

/**
 * The display names of everyone this account shares a household with, by user
 * id (#144: whose initial goes on a row the other person added). The
 * `profiles_select` policy is what limits the rows; no filter is needed.
 */
export function useMemberNames(householdId: string | undefined) {
  return useQuery({
    queryKey: ['profiles', 'names', householdId],
    enabled: !!householdId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.from('profiles').select('user_id, display_name');
      if (error) throw error;
      return Object.fromEntries(data.map((row) => [row.user_id, row.display_name]));
    },
  });
}

export interface Store {
  id: string;
  name: string;
  position: number;
  is_default: boolean;
  aisle_order: string[];
}

export function useStores(householdId: string | undefined) {
  return useQuery({
    queryKey: ['stores', householdId],
    enabled: !!householdId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Store[]> => {
      const { data, error } = await supabase
        .from('stores')
        .select('id, name, position, is_default, aisle_order')
        .eq('household_id', householdId!)
        .order('position');
      if (error) throw error;
      return data;
    },
  });
}

/**
 * The catalog as quick-add needs it (#73): what each name files under, and
 * whether the "Pick aisle" chip shows. A pick on the list refreshes it
 * (`useSetItemPlacement`).
 */
export function useCatalogLookup(householdId: string | undefined) {
  return useQuery({
    queryKey: ['ingredient_catalog', 'placement', householdId],
    enabled: !!householdId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<CatalogLookup> => {
      const { data, error } = await supabase
        .from('ingredient_catalog')
        .select('canonical_name, aliases, category')
        .eq('household_id', householdId!);
      if (error) throw error;
      return catalogLookup(data);
    },
  });
}

/** Optimistic toggle shared by the checked and skipped mutations below. */
function useToggleField(planId: string | undefined, field: 'is_checked' | 'is_skipped') {
  const queryClient = useQueryClient();
  const key = itemsKey(planId);
  return useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error, status } = await supabase
        .from('plan_items')
        .update(field === 'is_checked' ? { is_checked: value } : { is_skipped: value })
        .eq('id', id);
      if (error) throw Object.assign(error, { status });
    },
    // Network errors (dropped connection, not a server rejection) get up to 3 retries with backoff.
    retry: (failureCount, error) => failureCount < 3 && isNetworkError(error),
    retryDelay: (failureCount) => 500 * 2 ** failureCount,
    meta: { errorCode: 'E1603' },
    onMutate: async ({ id, value }) => {
      markPending(id);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ShopItem[]>(key);
      if (previous) {
        queryClient.setQueryData(
          key,
          previous.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
        );
      }
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      // Reported by the MutationCache, under meta.errorCode.
      toastError('E1603', 'Could not update that item. Try again.');
    },
    onSettled: (_data, _error, { id }) => {
      releasePending(id);
      if (pendingMutations.size === 0) queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

export function useToggleChecked(planId: string | undefined) {
  return useToggleField(planId, 'is_checked');
}

export function useToggleSkipped(planId: string | undefined) {
  return useToggleField(planId, 'is_skipped');
}

/**
 * Quick-add (4.8): a manual item pinned to the tab's store, in the aisle the
 * catalog gives it (Other if none), or a row already on the list un-ticked
 * instead (#73; `quickAddPlacement` works out which).
 * The household and week travel in the variables, not the hook's arguments: the
 * field can stay mounted when the week changes, and a write in flight must
 * refresh the week it was made for. A week nobody has touched has no plan row,
 * and the RPC creates it with the item in one transaction (#79). It returns the
 * plan id.
 *
 * What happens next depends on whether the page already had a plan:
 *
 * - It had one: its items query is mounted, so refresh it the way a toggle
 *   does. A fetch already in flight may have started before the insert, so
 *   cancel it first (an initial load would otherwise be joined, not
 *   restarted), and hold the refresh back while a toggle is pending: the last
 *   toggle to settle refetches, and a fetch now would put its checkmark back.
 * - It had none: the items are fetched before the mutation settles and the
 *   plan refreshed after, so the plan reaches the page with its items already
 *   cached. Without that the page swaps to its skeleton, which unmounts the
 *   quick-add field and drops the keyboard on the first item of an empty week.
 *   If that fetch fails, an empty list is cached instead: the page then shows
 *   an empty list and fills it on its own refetch, rather than the skeleton.
 *
 * A failure is thrown, not caught: the caller's toast shows, and the mutation
 * cache (createQueryClient) reports it. The key says which mutation it was.
 */
export function useQuickAddItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['quick-add-item'],
    meta: { errorCode: 'E1604' },
    mutationFn: async ({
      householdId,
      week,
      storeId,
      name,
      category,
      mergeItemId,
    }: {
      householdId: string | undefined;
      week: string;
      storeId: string;
      name: string;
      /** Missing: Other. */
      category?: string;
      mergeItemId?: string | null;
    }): Promise<string> => {
      if (!householdId) throw new Error('Quick-add needs a household');
      const { data, error } = await supabase.rpc('quick_add_item', {
        p_household_id: householdId,
        p_week_start: week,
        p_store_id: storeId,
        p_name: name,
        p_category: category,
        p_merge_item_id: mergeItemId ?? undefined,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async (planId, { householdId, week }) => {
      const key = itemsKey(planId);
      const planKeyForWeek = planKey(householdId, week);

      if (queryClient.getQueryData(planKeyForWeek)) {
        if (pendingMutations.size === 0) {
          await queryClient.cancelQueries({ queryKey: key });
          void queryClient.invalidateQueries({ queryKey: key });
        }
        return;
      }

      // The item is saved: a failed refresh must not turn that into an error.
      try {
        await queryClient.cancelQueries({ queryKey: key });
        await queryClient.fetchQuery({
          queryKey: key,
          queryFn: () => fetchPlanItems(planId),
          staleTime: 0,
        });
      } catch {
        queryClient.setQueryData<ShopItem[]>(key, (old) => old ?? []);
        void queryClient.invalidateQueries({ queryKey: key });
      }
      void queryClient.invalidateQueries({ queryKey: planKeyForWeek });
    },
  });
}

/**
 * The quantity field of the long-press sheet: a plain text update, one table.
 * The stored total is cleared so display-time conversion (P2-11) stops
 * overriding the typed text.
 */
export function useUpdateItemQuantity(planId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quantityDisplay }: { id: string; quantityDisplay: string | null }) => {
      const { error } = await supabase
        .from('plan_items')
        .update({ quantity_display: quantityDisplay, quantity: null, unit: null })
        .eq('id', id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: itemsKey(planId) }),
  });
}

/**
 * The category and store pickers of the long-press sheet (4.8): "write back
 * to the catalog" touches two tables, so it runs as the `set_item_placement`
 * RPC instead of a client-side sequence of writes.
 */
export function useSetItemPlacement(planId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      category,
      storeId,
      catalogName,
    }: {
      id: string;
      category: string;
      storeId: string;
      /** The key the catalog learns it under (#73): "tomato" for "Tomatoes". Missing: the name. */
      catalogName?: string;
    }) => {
      const { error } = await supabase.rpc('set_item_placement', {
        p_item_id: id,
        p_category: category,
        p_store_id: storeId,
        p_catalog_name: catalogName,
      });
      if (error) throw error;
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: itemsKey(planId) }),
        queryClient.invalidateQueries({ queryKey: ['ingredient_catalog'] }),
      ]),
  });
}

/** Delete with undo (spec 12): the same row, insert back on Undo rather than a confirm dialog. */
export function useDeleteItem(planId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('plan_items').delete().eq('id', id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: itemsKey(planId) }),
  });
}

export function useRestoreItem(planId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (item: ShopItem) => {
      const { error } = await supabase.from('plan_items').insert({
        id: item.id,
        plan_id: planId!,
        store_id: item.store_id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        quantity_display: item.quantity_display,
        purchase_display: item.purchase_display,
        category: item.category,
        is_checked: item.is_checked,
        is_skipped: item.is_skipped,
        is_manual: item.is_manual,
        is_staple: item.is_staple,
        is_liquid: item.is_liquid,
        is_optional: item.is_optional,
        sources: item.sources as unknown as Json,
        position: item.position,
      });
      if (error) throw error;
    },
    onError: (error) => reportError(error, { action: 'restore plan item' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: itemsKey(planId) }),
  });
}

export function usePlanItem(planId: string | undefined, itemId: string | undefined) {
  return useQuery({
    queryKey: ['plans', 'item', itemId],
    meta: { errorCode: 'E1602' },
    enabled: !!planId && !!itemId,
    queryFn: async (): Promise<(ShopItem & { store: { name: string } | null }) | null> => {
      const { data, error } = await supabase
        .from('plan_items')
        .select(
          `id, store_id, name, quantity, unit, quantity_display, purchase_display, category,
           is_checked, is_skipped, is_manual, is_staple, is_liquid, is_optional, sources, position,
           store:stores(name)`,
        )
        .eq('id', itemId!)
        .eq('plan_id', planId!)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as (ShopItem & { store: { name: string } | null }) | null;
    },
  });
}
