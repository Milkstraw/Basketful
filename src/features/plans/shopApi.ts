// Shopping mode data (spec 4.8): the plan's items and stores, and the
// screen's writes. Category and store changes from the long-press sheet go
// through the RPC below so the catalog write-back lands in the same
// transaction as the item update (multi-table write, per CLAUDE.md).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import type { Json } from '@/types/database';
import type { ShopItem } from './shop';

export const itemsKey = (planId: string | undefined) => ['plans', 'items', planId] as const;

export function usePlanItems(planId: string | undefined) {
  return useQuery({
    queryKey: itemsKey(planId),
    enabled: !!planId,
    queryFn: async (): Promise<ShopItem[]> => {
      const { data, error } = await supabase
        .from('plan_items')
        .select(
          `id, store_id, name, quantity, unit, quantity_display, purchase_display, category,
           is_checked, is_skipped, is_manual, is_staple, is_optional, sources, position`,
        )
        .eq('plan_id', planId!)
        .order('position');
      if (error) throw error;
      return data as unknown as ShopItem[];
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

/** Optimistic toggle shared by the checked and skipped mutations below. */
function useToggleField(planId: string | undefined, field: 'is_checked' | 'is_skipped') {
  const queryClient = useQueryClient();
  const key = itemsKey(planId);
  return useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase
        .from('plan_items')
        .update(field === 'is_checked' ? { is_checked: value } : { is_skipped: value })
        .eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, value }) => {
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
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

export function useToggleChecked(planId: string | undefined) {
  return useToggleField(planId, 'is_checked');
}

export function useToggleSkipped(planId: string | undefined) {
  return useToggleField(planId, 'is_skipped');
}

/** Quick-add (4.8): a manual item pinned to the tab's store, category "Other". */
export function useQuickAddItem(planId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ storeId, name }: { storeId: string; name: string }) => {
      const { error } = await supabase.from('plan_items').insert({
        plan_id: planId!,
        store_id: storeId,
        name,
        is_manual: true,
        category: 'Other',
      });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: itemsKey(planId) }),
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
    }: {
      id: string;
      category: string;
      storeId: string;
    }) => {
      const { error } = await supabase.rpc('set_item_placement', {
        p_item_id: id,
        p_category: category,
        p_store_id: storeId,
      });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: itemsKey(planId) }),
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
    enabled: !!planId && !!itemId,
    queryFn: async (): Promise<(ShopItem & { store: { name: string } | null }) | null> => {
      const { data, error } = await supabase
        .from('plan_items')
        .select(
          `id, store_id, name, quantity, unit, quantity_display, purchase_display, category,
           is_checked, is_skipped, is_manual, is_staple, is_optional, sources, position,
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
