// #70: the caller's display name. Spec: docs/specs/70-household-display-names.md.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { reportError } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import { useSession } from './AuthProvider';

/** The caller's own profile; null when they have not picked a name yet. */
export function useProfile() {
  const userId = useSession()?.user.id;
  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    staleTime: Infinity,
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
    },
    onError: (error) => reportError(error, { scope: 'auth.saveProfile' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['profile', userId] }),
  });
}
