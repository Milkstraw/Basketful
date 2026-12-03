// P7-05/P7-06: the hooks behind /admin (spec 14).
//
// Every privileged action here is one of P7's RPCs, which raise 42501 for a
// caller who is not in platform_admins. usePlatformAdmin below is a UI
// convenience - it decides whether the entrance appears - and not a security
// boundary: the screen would be just as safe without it. What the check does
// buy is that a non-admin fires no admin query at all, so their error log does
// not fill with refusals; every read here takes `enabled` and the page passes
// the resolved check into it.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/features/auth/AuthProvider';
import type { ErrorCode } from '@/lib/errorCodes';

/** One sentence for a refusal, in one place, so the whole screen reads alike. */
export function adminErrorMessage(error: unknown): string {
  const e = error as { code?: string; message?: string } | null;
  const message = e?.message?.trim();
  if (e?.code === '42501') {
    // Not "try again": trying again is exactly what will not help.
    return message && message !== 'not permitted'
      ? `Not permitted — ${message}.`
      : 'Not permitted.';
  }
  if (!message) return 'Something went wrong. Try again.';
  return `${message.charAt(0).toUpperCase()}${message.slice(1)}.`;
}

/** #115: the code beside adminErrorMessage's sentence, by the SQLSTATE the RPC raised. */
export function adminErrorCode(error: unknown): ErrorCode {
  switch ((error as { code?: unknown } | null)?.code) {
    case '42501':
      return 'E1801';
    case 'BF409':
      return 'E1802';
    case 'P0002':
      return 'E1803';
    case '22023':
      return 'E1804';
    default:
      return 'E1899';
  }
}

/**
 * The caller's own platform_admins row. Select-own RLS means a non-admin gets
 * nothing rather than an error, so `false` and "not signed in" look the same,
 * which is what the entrance wants.
 */
export function usePlatformAdmin() {
  const session = useSession();
  return useQuery({
    queryKey: ['platform-admin', session?.user.id],
    enabled: !!session,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('platform_admins')
        .select('user_id')
        .maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });
}

export interface PendingAccount {
  user_id: string;
  email: string;
  created_at: string;
}

export function usePendingAccounts(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'pending'],
    enabled,
    queryFn: async (): Promise<PendingAccount[]> => {
      const { data, error } = await supabase.rpc('admin_list_pending');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export interface MemberRow {
  household_id: string | null;
  household_name: string | null;
  user_id: string | null;
  email: string | null;
  role: string | null;
}

/**
 * Households with their members, plus every approved account that is in no
 * household as a row with a null household. One call answers the membership
 * area and supplies the names the audit log renders its ids with.
 */
export function useAdminMembers(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'members'],
    enabled,
    queryFn: async (): Promise<MemberRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_members');
      if (error) throw error;
      return (data ?? []) as unknown as MemberRow[];
    },
  });
}

export interface AuditRow {
  id: string;
  actor_user_id: string;
  action: string;
  target_household_id: string | null;
  target_user_id: string | null;
  detail: unknown;
  created_at: string;
}

/**
 * Append-only and growing, so it is paged from the first day rather than when
 * it gets slow. `limit` is the page the caller has asked for so far.
 */
export function useAuditLog(enabled: boolean, limit: number) {
  return useQuery({
    queryKey: ['admin', 'audit', limit],
    enabled,
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await supabase
        .from('admin_audit_log')
        .select(
          'id, actor_user_id, action, target_household_id, target_user_id, detail, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Which recipes are already curated. Globals are readable by every signed-in
 * user (0019), and promoted_from_recipe_id is the back-link promote records,
 * so this needs no RPC of its own.
 */
export function useCuratedSources(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'curated'],
    enabled,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('recipes')
        .select('promoted_from_recipe_id')
        .is('household_id', null)
        .not('promoted_from_recipe_id', 'is', null);
      if (error) throw error;
      return data.map((r) => r.promoted_from_recipe_id!).filter(Boolean);
    },
  });
}

export interface SystemState {
  households: number;
  members: number;
  recipes: number;
  imports_this_week: number;
  keepalive_last_run: string | null;
}

/**
 * A stale heartbeat is the whole reason the line exists (spec 14 item 4),
 * which fixes the threshold at three days.
 *
 * Note that keepalive.mts is scheduled every third day, so a healthy heartbeat
 * is very nearly three days old just before each run and the panel can say
 * "stale" for those last minutes. Left at three days because the spec names
 * that number; four would drop the false positive and still catch a missed
 * run well inside Supabase's seven-day pause.
 */
export const HEARTBEAT_STALE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * One call for the whole panel, not five queries. Counts only - it is the one
 * read in P7 that crosses every household without an action to justify it, so
 * the RPC is where that limit is enforced.
 */
export function useSystemState(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'state'],
    meta: { errorCode: 'E1805' },
    enabled,
    queryFn: async (): Promise<SystemState> => {
      const { data, error } = await supabase.rpc('admin_system_state');
      if (error) throw error;
      return data as unknown as SystemState;
    },
  });
}

/**
 * Refetch after every mutation rather than editing the cache by hand: the
 * queue moves under the admin (a new sign-up, a second admin) and a list that
 * lies when a call fails is worse than a half-second wait. Every action writes
 * an audit row and can move one of the panel's counts, so 'audit' and 'state'
 * are always invalidated.
 *
 * PromiseLike rather than Promise: a supabase builder is thenable but is not
 * a Promise, so it is passed straight through instead of being wrapped.
 */
function useAdminMutation<V>(
  keys: string[],
  run: (variables: V) => PromiseLike<{ error: unknown }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (variables: V) => {
      const { error } = await run(variables);
      if (error) throw error;
    },
    meta: { errorCode: adminErrorCode },
    onSettled: () => {
      for (const key of [...keys, 'audit', 'state']) {
        void queryClient.invalidateQueries({ queryKey: ['admin', key] });
      }
    },
  });
}

export function useApproveAccount() {
  return useAdminMutation<string>(['pending', 'members'], (userId) =>
    supabase.rpc('admin_approve_account', { p_user_id: userId }),
  );
}

export function useRevokeAccount() {
  return useAdminMutation<string>(['pending', 'members'], (userId) =>
    supabase.rpc('admin_revoke_account', { p_user_id: userId }),
  );
}

export function useRejectAccount() {
  return useAdminMutation<string>(['pending', 'members'], (userId) =>
    supabase.rpc('admin_reject_account', { p_user_id: userId }),
  );
}

export interface MemberVars {
  userId: string;
  householdId: string;
  role: string;
}

export function useAddMember() {
  return useAdminMutation<MemberVars>(['members', 'pending'], (v) =>
    supabase.rpc('admin_add_member', {
      p_user_id: v.userId,
      p_household_id: v.householdId,
      p_role: v.role,
    }),
  );
}

export function useCreateHouseholdFor() {
  return useAdminMutation<{ userId: string; name: string }>(['members'], (v) =>
    supabase.rpc('admin_create_household_for', { p_user_id: v.userId, p_name: v.name }),
  );
}

/** #146: every household's plan, through the admin select policy on households. */
export function useHouseholdPlans(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'plans'],
    enabled,
    queryFn: async (): Promise<Map<string, string>> => {
      const { data, error } = await supabase.from('households').select('id, plan');
      if (error) throw error;
      return new Map(data.map((h) => [h.id, h.plan]));
    },
  });
}

export function useSetPlan() {
  return useAdminMutation<{ householdId: string; plan: string }>(['plans'], (v) =>
    supabase.rpc('admin_set_plan', { p_household_id: v.householdId, p_plan: v.plan }),
  );
}

export function useSetRole() {
  return useAdminMutation<MemberVars>(['members'], (v) =>
    supabase.rpc('admin_set_role', {
      p_user_id: v.userId,
      p_household_id: v.householdId,
      p_role: v.role,
    }),
  );
}

export function useRemoveMember() {
  return useAdminMutation<{ userId: string; householdId: string }>(['members'], (v) =>
    supabase.rpc('admin_remove_member', { p_user_id: v.userId, p_household_id: v.householdId }),
  );
}

export function useCopyRecipe() {
  return useAdminMutation<{ recipeId: string; householdId: string }>([], (v) =>
    supabase.rpc('admin_copy_recipe', {
      p_recipe_id: v.recipeId,
      p_target_household_id: v.householdId,
    }),
  );
}

export function usePromoteRecipe() {
  return useAdminMutation<string>(['curated'], (recipeId) =>
    supabase.rpc('admin_promote_recipe', { p_recipe_id: recipeId }),
  );
}

export function useDemoteRecipe() {
  return useAdminMutation<string>(['curated'], (recipeId) =>
    supabase.rpc('admin_demote_recipe', { p_recipe_id: recipeId }),
  );
}
