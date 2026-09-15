// P3-02: store management writes (spec 4.8, 7 Settings). Add, rename, and
// aisle-order edits are single-row writes and go straight to the client per
// CLAUDE.md; reorder, set-default, and delete touch more than one row and
// run through the RPCs in 0017_store_settings.sql.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useStores, type Store } from '@/features/plans/shopApi';
import { supabase } from '@/lib/supabase';

export { useStores, type Store };

function useInvalidateStores(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['stores', householdId] });
}

export function useAddStore(householdId: string | undefined, stores: Store[]) {
  const invalidate = useInvalidateStores(householdId);
  return useMutation({
    mutationFn: async (name: string) => {
      const { error } = await supabase.from('stores').insert({
        household_id: householdId!,
        name,
        position: stores.length,
        is_default: stores.length === 0,
      });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

export function useRenameStore(householdId: string | undefined) {
  const invalidate = useInvalidateStores(householdId);
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { error } = await supabase.from('stores').update({ name }).eq('id', id);
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

export function useMoveStore(householdId: string | undefined) {
  const invalidate = useInvalidateStores(householdId);
  return useMutation({
    mutationFn: async ({ id, direction }: { id: string; direction: 'up' | 'down' }) => {
      const { error } = await supabase.rpc('move_store', {
        p_store_id: id,
        p_direction: direction,
      });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

export function useSetDefaultStore(householdId: string | undefined) {
  const invalidate = useInvalidateStores(householdId);
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('set_default_store', { p_store_id: id });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

export function useDeleteStore(householdId: string | undefined) {
  const invalidate = useInvalidateStores(householdId);
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_store', { p_store_id: id });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}

export function useSetAisleOrder(householdId: string | undefined) {
  const invalidate = useInvalidateStores(householdId);
  return useMutation({
    mutationFn: async ({ id, aisleOrder }: { id: string; aisleOrder: string[] }) => {
      const { error } = await supabase
        .from('stores')
        .update({ aisle_order: aisleOrder })
        .eq('id', id);
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}
