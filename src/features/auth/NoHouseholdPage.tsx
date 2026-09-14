// Spec 5: an authenticated user with no membership sees this and nothing else.
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/LogoMark';
import { signOut, useSession } from './AuthProvider';

export function NoHouseholdPage() {
  const email = useSession()?.user.email;
  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col justify-center gap-6 px-6">
      <LogoMark size={44} />
      <h1 className="text-heading">
        You're not part of a <b className="font-bold">household</b> yet
      </h1>
      <p className="text-body text-muted">
        Signed in as {email}. Ask the household owner to add this account.
      </p>
      <Button variant="surface" size="sm" className="self-start" onClick={() => signOut()}>
        Sign out
      </Button>
    </main>
  );
}
