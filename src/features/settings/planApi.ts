// #146: the household's plan, its limits, and what it has used.
import { useQuery } from '@tanstack/react-query';
import { useHousehold } from '@/features/auth/AuthProvider';
import type { HouseholdPlan } from '@/lib/plan';
import { supabase } from '@/lib/supabase';

export const PLAN_QUERY_KEY = 'household-plan';

export function useHouseholdPlan() {
  const householdId = useHousehold().data?.household_id;
  return useQuery({
    queryKey: [PLAN_QUERY_KEY, householdId],
    enabled: !!householdId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('household_plan', {
        p_household_id: householdId!,
      });
      if (error) throw error;
      return data as unknown as HouseholdPlan | null;
    },
  });
}
