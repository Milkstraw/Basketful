// Spec 7 screen 1: a Google button. Nothing else.
import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/LogoMark';
import { APP_NAME } from '@/app/constants';
import { LOCAL_TEST_SIGNIN, signInAsLocalTestUser, signInWithGoogle } from './AuthProvider';

export function SignInPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col justify-center gap-8 px-6">
      <div className="flex flex-col items-start gap-4">
        <LogoMark size={44} />
        <h1 className="text-heading">
          Welcome to <b className="font-bold">{APP_NAME}</b>
        </h1>
      </div>
      <Button onClick={() => signInWithGoogle()}>
        <LogIn /> Continue with Google
      </Button>
      {LOCAL_TEST_SIGNIN && (
        <Button variant="surface" onClick={() => signInAsLocalTestUser()}>
          Sign in as local test user
        </Button>
      )}
    </main>
  );
}
