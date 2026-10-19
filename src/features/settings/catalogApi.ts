// P3-02: ingredient catalog editor (spec 3 ingredient_catalog, 4.7 purchase
// units, 7 Settings "staples list, catalog editor"). All single-row writes
// on one table, so straight client calls per CLAUDE.md — no RPC needed.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export interface CatalogItem {
  id: string;
  canonical_name: string;
  aliases: string[];
  category: string;
  is_staple: boolean;
  is_liquid: boolean;
  store_id: string | null;
  purchase_unit: string | null;
  purchase_size: number | null;
}

const catalogKey = (householdId: string | undefined) => ['catalog', householdId] as const;

/**
 * `enabled` is how the Settings section keeps the catalog off the wire until
 * someone opens it: it is the one query on that screen whose size grows with
 * use, and nothing above the fold needs it.
 */
export function useCatalog(householdId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: catalogKey(householdId),
    enabled: !!householdId && enabled,
    queryFn: async (): Promise<CatalogItem[]> => {
      const { data, error } = await supabase
        .from('ingredient_catalog')
        .select(
          'id, canonical_name, aliases, category, is_staple, is_liquid, store_id, purchase_unit, purchase_size',
        )
        .eq('household_id', householdId!)
        .order('canonical_name');
      if (error) throw error;
      return data;
    },
  });
}

export function useAddCatalogItem(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { error } = await supabase
        .from('ingredient_catalog')
        .insert({ household_id: householdId!, canonical_name: name.toLowerCase() });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: catalogKey(householdId) }),
  });
}

export interface CatalogItemEdits {
  aliases: string[];
  category: string;
  is_staple: boolean;
  is_liquid: boolean;
  store_id: string | null;
  purchase_unit: string | null;
  purchase_size: number | null;
}

export function useUpdateCatalogItem(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, edits }: { id: string; edits: Partial<CatalogItemEdits> }) => {
      const { error } = await supabase.from('ingredient_catalog').update(edits).eq('id', id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: catalogKey(householdId) }),
  });
}

export function useDeleteCatalogItem(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('ingredient_catalog').delete().eq('id', id);
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: catalogKey(householdId) }),
  });
}

export function useRestoreCatalogItem(householdId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (item: CatalogItem) => {
      const { error } = await supabase
        .from('ingredient_catalog')
        .insert({ household_id: householdId!, ...item });
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: catalogKey(householdId) }),
  });
}
