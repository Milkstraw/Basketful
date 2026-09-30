// REL-03: `user_settings.last_seen_version` (0031), the newest release whose
// notes this user has dismissed. Per account, so a second device does not show
// the same card again.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const key = (userId: string | undefined) => ['last-seen-version', userId];

/** `null` when never recorded, including when the user has no settings row. */
export function useLastSeenVersion(userId: string | undefined) {
  return useQuery({
    queryKey: key(userId),
    enabled: !!userId,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_settings')
        .select('last_seen_version')
        .maybeSingle();
      if (error) throw error;
      return data?.last_seen_version ?? null;
    },
  });
}

/**
 * Records `version` as seen. A failure is reported by the global mutation
 * cache and otherwise ignored: the card shows again next launch, which is the
 * right outcome and not worth a toast.
 */
export function useRecordSeenVersion(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (version: string) => {
      const { error } = await supabase
        .from('user_settings')
        .upsert({ user_id: userId!, last_seen_version: version }, { onConflict: 'user_id' });
      if (error) throw error;
      return version;
    },
    onSuccess: (version) => queryClient.setQueryData(key(userId), version),
  });
}
