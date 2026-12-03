import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { RefreshCw } from 'lucide-react';
import { ErrorCode } from '@/components/ErrorCode';
import type { ErrorCode as Code } from '@/lib/errorCodes';
import { Button } from '@/components/ui/button';
import { SplashHold } from '@/app/SplashHold';
import { supabase } from '@/lib/supabase';
import { signOut, useHousehold, useSession, useSessionLost } from './AuthProvider';
import { NameForm } from './NameForm';
import { NoHouseholdPage } from './NoHouseholdPage';
import { useProfile } from './profileApi';
import { SignInPage } from './SignInPage';
import { rememberRoute, takeRoute } from './attemptedRoute';
import { isTransientFailure } from './transientFailure';

/**
 * Session gone, cause unstated. Deliberately not a countdown and not a retry
 * counter: the only thing that evicts anyone is the token endpoint saying the
 * refresh token is dead, which arrives as a SIGNED_OUT and renders the form
 * instead of this. Everything else waits here for as long as it takes, with a
 * way out for anyone who would rather just sign in again.
 */
function ReconnectingPage({ code, onRetry }: { code: Code; onRetry: () => void }) {
  // One refresh on arrival, so the common case heals itself: the access token
  // was rejected but the refresh token is still good, and nothing else would
  // ever ask. The query it failed on has staleTime Infinity and auth-js's own
  // timer does not run while the tab is hidden, so without this the screen
  // waits for a tap that may never come. refreshSession() serialises inside
  // the library, so it cannot race the timer into consuming a rotated token.
  useEffect(() => {
    void supabase.auth.refreshSession();
  }, []);
  return (
    <main role="alert" className="mx-auto flex max-w-[720px] flex-col items-start gap-4 px-6 py-12">
      <div className="text-muted [&_svg]:size-8">
        <RefreshCw />
      </div>
      <h1 className="text-heading">
        <b className="font-bold">Reconnecting</b>
      </h1>
      <div className="flex flex-col gap-2 text-body text-muted">
        <p>
          The connection dropped before this could load. Nothing has been lost, and it will come
          back on its own once there is signal again.
        </p>
      </div>
      <ErrorCode code={code} />
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            void supabase.auth.refreshSession();
            onRetry();
          }}
        >
          Try again
        </Button>
        <Button variant="surface" onClick={() => void signOut()}>
          Sign in again
        </Button>
      </div>
    </main>
  );
}

function NameStep() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col justify-center gap-6 px-6">
      <h1 className="text-heading">
        What should we <b className="font-bold">call you?</b>
      </h1>
      <p className="text-body text-muted">
        Your household sees this name. You can change it any time in Settings.
      </p>
      <NameForm />
      <Button variant="surface" size="sm" className="self-start" onClick={() => void signOut()}>
        Sign out
      </Button>
    </main>
  );
}

// Layout route: signed out -> sign in; signed in without a household -> the
// waiting screen; otherwise the app. Renders nothing of its own while either
// is loading so the sign-in screen never flashes for a returning user; the
// loading screen from index.html stays up over that gap instead (#143).
export function AuthGate() {
  const session = useSession();
  const lost = useSessionLost();
  const household = useHousehold();
  // Fetched alongside the household, not after it, so a normal load gains no
  // round trip.
  const profile = useProfile();
  const location = useLocation();
  const navigate = useNavigate();
  const signedOut = session === null && !lost;

  // P6-05. A sign-out mid-shop used to land back at `/` after signing in, and
  // the Google round trip loses the path outright - it returns to the origin.
  // Capturing it here rather than in SignInPage covers both, since every way
  // in renders through this gate.
  useEffect(() => {
    if (signedOut) rememberRoute(location.pathname + location.search);
  }, [signedOut, location.pathname, location.search]);

  useEffect(() => {
    if (!session) return;
    // Reads and clears, so a second pass (StrictMode, a token refresh) finds
    // nothing and leaves the user where they are. An unknown path is not a
    // loop: the catch-all route sends it to the default in one hop.
    const to = takeRoute();
    if (to) void navigate(to, { replace: true });
  }, [session, navigate]);

  if (session === undefined) return <SplashHold />;
  if (session === null) {
    return lost ? (
      <ReconnectingPage code="E1106" onRetry={() => void household.refetch()} />
    ) : (
      <SignInPage />
    );
  }
  if (household.isPending) return <SplashHold />;
  // This used to be a bare `throw`, which meant the error boundary's "Something
  // broke" for the two failures P6 exists to survive: a query made with a token
  // the server has stopped accepting, and one made with no radio. Both wait
  // here instead. A real fault still throws - that is worth surfacing.
  if (household.isError) {
    if (isTransientFailure(household.error)) {
      return <ReconnectingPage code="E1105" onRetry={() => void household.refetch()} />;
    }
    throw household.error;
  }
  if (!household.data) return <NoHouseholdPage />;
  // #70: a member with no name yet (the owners, from before names existed) is
  // asked once. Only a successful read with no row asks: a failed read lets
  // the app through, so an offline open is never locked out. Once it has, a
  // refetch on focus must not swap the open screen for the step, so it waits
  // for the next load of the app.
  if (profile.isPending) return <SplashHold />;
  if (profile.isSuccess && !profile.data && profile.errorUpdateCount === 0) return <NameStep />;
  return <Outlet />;
}
