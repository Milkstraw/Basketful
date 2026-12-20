// #70: the caller's display name. Spec: docs/specs/70-household-display-names.md.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useSession } from './AuthProvider';

/** The caller's own profile; null when they have not picked a name yet. */
export function useProfile() {
  const userId = useSession()?.user.id;
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    staleTime: Infinity,
    // No retries: AuthGate waits on this before rendering, and a failed read
    // lets the app through, so retrying would only hold a blank screen.
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('user_id', userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** Upsert on user_id: a double tap or a save from two devices converges. */
export function useSaveProfile() {
  const userId = useSession()?.user.id;
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (displayName: string) => {
      if (!userId) throw new Error('not signed in');
      const { error } = await supabase
        .from('profiles')
        .upsert({ user_id: userId, display_name: displayName }, { onConflict: 'user_id' });
      if (error) throw error;
      return displayName;
    },
    // The saved value is known, so no second request to read it back.
    // Failures reach reportError through the app's MutationCache, with the code.
    meta: { errorCode: 'E1104' },
    onSuccess: (displayName) =>
      queryClient.setQueryData(['profile', userId], { display_name: displayName }),
  });
}
