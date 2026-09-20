import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { hasStoredToken, readStoredSession } from './storedSession';

// `session`: undefined = still reading storage; null = no session to render.
// `lost` splits that null in two. A session we watched go away without an
// answer - a getSession() that failed with an entry still in storage, a
// session that vanished without a SIGNED_OUT - is not the same thing as never
// having had one, and only the second is the sign-in form. The first is the
// reconnecting state, because "you are not logging in in the store" (spec 5)
// is a promise a dropped radio must not break.
interface Auth {
  session: Session | null | undefined;
  lost: boolean;
}

const AuthContext = createContext<Auth>({ session: undefined, lost: false });

// Whether the SIGNED_OUT about to arrive is one we asked for. Module scope
// because signOut() is a bare function, not a hook, and it has to be set
// before the call is awaited: supabase-js drops the local session and emits
// the event inside that await.
let deliberateSignOut = false;

// iOS fires visibilitychange freely, and a second refresh racing the first is
// the classic way to consume a rotated refresh token and never receive its
// replacement. supabase-js serialises internally; this keeps us from queueing
// behind it in the first place.
let resumeRefreshInFlight = false;

async function refreshOnResume(): Promise<void> {
  if (document.visibilityState !== 'visible' || resumeRefreshInFlight) return;
  resumeRefreshInFlight = true;
  try {
    // refreshSession() reports a definitive rejection the same way the timer
    // does - through onAuthStateChange - so there is nothing to do with the
    // answer here. Everything else is a frozen webview waking on a dead radio,
    // which is not a fault and must not become a toast or a sign-out.
    await supabase.auth.refreshSession();
  } catch {
    // Same: quiet by design.
  } finally {
    resumeRefreshInFlight = false;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<Auth>({ session: undefined, lost: false });
  useEffect(() => {
    let cancelled = false;
    const settle = (session: Session | null, lost = false) => {
      if (!cancelled) setAuth({ session, lost });
    };
    // A read that could not answer is not an answer of "signed out". Fall back
    // to what supabase-js persisted: an unverified session still renders the
    // app, and RLS is the authority on every query made with it. Only an
    // absent, empty or corrupt entry is a genuine signed-out state.
    const fromStorage = (errored: boolean) => {
      const stored = readStoredSession();
      if (stored) return settle(stored);
      settle(null, errored && hasStoredToken());
    };
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        // A read failure is not a sign-out, but it still has to reach the log.
        if (error) reportError(error, { scope: 'auth.getSession' });
        if (data.session) return settle(data.session);
        fromStorage(!!error);
      })
      .catch((error: unknown) => {
        reportError(error, { scope: 'auth.getSession' });
        fromStorage(true);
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
        // auth-js only removes the session when the token endpoint gave a
        // definitive answer (a non-retryable AuthError against an access token
        // that has actually expired); a network failure, a 5xx or a timeout
        // leaves the session in place and never reaches here. So a SIGNED_OUT
        // is the server saying the refresh token is dead, and that goes
        // straight to the sign-in form, online or not.
        return settle(null);
      }
      // Any other event that arrives without a session took one away without
      // saying why, which is the reconnecting state rather than the form - but
      // only if there was one to take. auth-js hands every new subscriber an
      // INITIAL_SESSION, and on a first visit that carries null; an empty
      // storage is how the two are told apart.
      settle(next, next === null && hasStoredToken());
    });
    // P6-03: iOS freezes the webview when the app is backgrounded, so
    // supabase-js's auto-refresh timer never fires while it is away. Reopening
    // after a day would otherwise race the first query against a token that
    // expired overnight.
    //
    // What keeps the expired token off the wire is not the order of these
    // listeners - react-query's focus handler is registered first, by the
    // queries mounted below us - but the auth lock: every PostgREST request
    // awaits auth.getSession() to build its Authorization header, and that
    // serialises behind a refresh already in flight. Starting the refresh on
    // the same event is what puts it in front of the refetch wave rather than
    // behind it.
    document.addEventListener('visibilitychange', refreshOnResume);
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
      document.removeEventListener('visibilitychange', refreshOnResume);
    };
  }, []);
  return <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>;
}

export function useSession() {
  return useContext(AuthContext).session;
}

/** Whether a session we had is gone for a reason nobody gave us. */
export function useSessionLost() {
  return useContext(AuthContext).lost;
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
