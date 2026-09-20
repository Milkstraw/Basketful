import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { hasStoredToken } from './storedSession';

// undefined = still reading storage; null = signed out.
const SessionContext = createContext<Session | null | undefined>(undefined);

// Whether the SIGNED_OUT about to arrive is one we asked for. Module scope
// because signOut() is a bare function, not a hook, and it has to be set
// before the call is awaited: supabase-js drops the local session and emits
// the event inside that await.
let deliberateSignOut = false;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        // A read failure is signed-out as far as the UI goes, but it is not the
        // same thing, so it has to reach the log rather than look like a sign-out.
        if (error) reportError(error, { scope: 'auth.getSession' });
        setSession(data.session);
      })
      .catch((error: unknown) => {
        reportError(error, { scope: 'auth.getSession' });
        setSession(null);
      });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      // P6-01: the only signal that tells the three causes of "signed out"
      // apart is whether we asked for it. Everything else - a paused project,
      // a refresh that lost the race, iOS evicting storage - arrives here as
      // an unexplained SIGNED_OUT, so report it with the two facts that
      // separate them. The token value itself never goes in the context.
      if (event === 'SIGNED_OUT') {
        if (!deliberateSignOut) {
          reportError(new Error('unexpected sign-out'), {
            scope: 'auth.signedOut',
            online: navigator.onLine,
            hadStoredToken: hasStoredToken(),
          });
        }
        deliberateSignOut = false;
      }
      setSession(next);
    });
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

// Spec 5: every new account waits for the owner to set approved_at.
export function useApproval() {
  const session = useSession();
  return useQuery({
    queryKey: ['approval', session?.user.id],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('account_approvals')
        .select('approved_at')
        .maybeSingle();
      if (error) throw error;
      return !!data?.approved_at;
    },
  });
}

export async function createHousehold(name: string) {
  const { data, error } = await supabase.rpc('create_household', { p_name: name });
  if (error) throw error;
  return data;
}

// Wrong-password and taken-email are expected answers, not faults, so the
// caller shows them and nothing is reported.
export function signInWithPassword(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

export function signUpWithPassword(email: string, password: string) {
  return supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin },
  });
}

export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) reportError(error, { scope: 'auth.signInWithGoogle' });
  return { data, error };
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

// `scope: 'local'` on purpose: the default revokes the user's sessions
// everywhere, so signing out on the laptop killed the phone's session while it
// still held a signature-valid token — the app kept working and every Netlify
// function answered 401 until that token expired.
export async function signOut() {
  deliberateSignOut = true;
  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) reportError(error, { scope: 'auth.signOut' });
    return { error };
  } finally {
    // The listener has already run and cleared this by now (auth-js notifies
    // subscribers inside the await). Clearing again is what keeps a signOut()
    // that threw from latching the flag and swallowing the next real report.
    deliberateSignOut = false;
  }
}
