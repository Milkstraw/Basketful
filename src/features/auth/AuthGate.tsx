import { Outlet } from 'react-router';
import { useHousehold, useSession } from './AuthProvider';
import { NoHouseholdPage } from './NoHouseholdPage';
import { SignInPage } from './SignInPage';

// Layout route: signed out -> sign in; signed in without a household -> the
// waiting screen; otherwise the app. Renders nothing while either is loading
// so the sign-in screen never flashes for a returning user.
export function AuthGate() {
  const session = useSession();
  const household = useHousehold();
  if (session === undefined) return null;
  if (session === null) return <SignInPage />;
  if (household.isPending) return null;
  if (household.isError) throw household.error;
  if (!household.data) return <NoHouseholdPage />;
  return <Outlet />;
}
