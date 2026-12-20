// Spec 7 screen 1: Google, or email and password. The same form signs up.
import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { ErrorCode } from '@/components/ErrorCode';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LogoMark } from '@/components/LogoMark';
import { APP_NAME } from '@/app/constants';
import { Field } from '@/features/recipes/RecipeForm';
import type { ErrorCode as Code } from '@/lib/errorCodes';
import {
  LOCAL_TEST_SIGNIN,
  signInAsLocalTestUser,
  signInWithGoogle,
  signInWithPassword,
  signUpWithPassword,
} from './AuthProvider';

const MIN_PASSWORD = 8;

export function SignInPage() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>(
    // The home page's "request access" links here (spec 15).
    new URLSearchParams(window.location.search).get('mode') === 'sign-up' ? 'sign-up' : 'sign-in',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  /** A failure has a code (#115); a hint about the form does not. */
  const [error, setError] = useState<{ text: string; code?: Code } | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const signingUp = mode === 'sign-up';

  async function submit() {
    if (signingUp && password.length < MIN_PASSWORD) {
      return setError({ text: `Use at least ${MIN_PASSWORD} characters for the password.` });
    }
    if (signingUp && password !== confirm) return setError({ text: 'The passwords do not match.' });
    setBusy(true);
    setError(null);
    const result = signingUp
      ? await signUpWithPassword(email.trim(), password)
      : await signInWithPassword(email.trim(), password);
    setBusy(false);
    // Success with a session: AuthProvider's listener moves the gate on.
    if (result.error) setError({ text: result.error.message, code: signingUp ? 'E1102' : 'E1101' });
    else if (!result.data.session) setCheckEmail(true);
  }

  function switchMode() {
    setMode(signingUp ? 'sign-in' : 'sign-up');
    setError(null);
    setConfirm('');
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col justify-center gap-8 px-6 py-10">
      <div className="flex flex-col items-start gap-4">
        <LogoMark size={44} />
        <h1 className="text-heading">
          {signingUp ? 'Create an account for ' : 'Welcome to '}
          <b className="font-bold">{APP_NAME}</b>
        </h1>
      </div>

      {checkEmail ? (
        <div className="flex flex-col gap-4">
          <p className="text-body">
            Check {email.trim()} for a link to confirm the account, then sign in.
          </p>
          <Button
            variant="surface"
            className="self-start"
            onClick={() => {
              setCheckEmail(false);
              setMode('sign-in');
            }}
          >
            Back to sign in
          </Button>
        </div>
      ) : (
        <>
          <Button onClick={() => signInWithGoogle()}>
            <LogIn /> Continue with Google
          </Button>

          <div className="flex items-center gap-3 text-label text-muted uppercase" aria-hidden>
            <span className="h-px flex-1 bg-ink/10" />
            or
            <span className="h-px flex-1 bg-ink/10" />
          </div>

          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) void submit();
            }}
          >
            <Field label="Email">
              {(id) => (
                <Input
                  id={id}
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </Field>
            <Field label="Password">
              {(id) => (
                <Input
                  id={id}
                  type="password"
                  autoComplete={signingUp ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              )}
            </Field>
            {signingUp && (
              <Field label="Confirm password">
                {(id) => (
                  <Input
                    id={id}
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                )}
              </Field>
            )}
            {error && (
              <div role="alert" className="flex flex-col items-start">
                <p className="text-body text-danger">{error.text}</p>
                {error.code && <ErrorCode code={error.code} />}
              </div>
            )}
            <Button type="submit" variant="olive" disabled={busy}>
              {signingUp ? 'Create account' : 'Sign in'}
            </Button>
            <Button type="button" variant="link" className="self-center" onClick={switchMode}>
              {signingUp ? 'Have an account? Sign in' : 'New here? Create an account'}
            </Button>
          </form>
        </>
      )}

      {LOCAL_TEST_SIGNIN && (
        <Button variant="surface" onClick={() => signInAsLocalTestUser()}>
          Sign in as local test user
        </Button>
      )}
    </main>
  );
}
