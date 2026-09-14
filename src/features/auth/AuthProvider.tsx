import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

// undefined = still reading storage; null = signed out.
const SessionContext = createContext<Session | null | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}

// The caller's household membership, or null when RLS returns nothing (spec 5).
export function useHousehold() {
  const session = useSession();
  return useQuery({
    queryKey: ['household', session?.user.id],
    enabled: !!session,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('household_members')
        .select('household_id, role')
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function signInWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
}

// Dev only, against the local stack: an anonymous session that
// supabase/seed.sql adds to the seeded household. Never compiled into a
// production build (import.meta.env.DEV is false there).
export const LOCAL_TEST_SIGNIN =
  import.meta.env.DEV &&
  /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(import.meta.env.VITE_SUPABASE_URL);

export function signInAsLocalTestUser() {
  if (!LOCAL_TEST_SIGNIN) throw new Error('local test sign-in is only for the local stack');
  return supabase.auth.signInAnonymously();
}

export function signOut() {
  return supabase.auth.signOut();
}
