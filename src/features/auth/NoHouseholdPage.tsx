// Spec 5: a signed-in account with no household. Pending accounts wait for
// the owner; approved ones name and create their own household.
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ErrorCode } from '@/components/ErrorCode';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LogoMark } from '@/components/LogoMark';
import { Field } from '@/features/recipes/RecipeForm';
import { reportError } from '@/lib/report';
import { createHousehold, signOut, useApproval, useSession } from './AuthProvider';
import { NameForm } from './NameForm';
import { useProfile } from './profileApi';

export function NoHouseholdPage() {
  const email = useSession()?.user.email;
  const approval = useApproval();
  if (approval.isPending) return null;
  if (approval.isError) throw approval.error;

  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col justify-center gap-6 px-6">
      <LogoMark size={44} />
      {approval.data ? <CreateHousehold /> : <Waiting email={email} />}
      <Button variant="surface" size="sm" className="self-start" onClick={() => signOut()}>
        Sign out
      </Button>
    </main>
  );
}

// #70: the name is asked for here, before approval, so it exists by the time
// the account joins a household.
function Waiting({ email }: { email: string | undefined }) {
  const profile = useProfile();
  const name = profile.data?.display_name;
  return (
    <>
      <h1 className="text-heading">
        Waiting for <b className="font-bold">approval</b>
      </h1>
      {/* A failed read shows the form too: saving is an upsert, so asking again is harmless. */}
      {!profile.isPending && !name && <NameForm />}
      <p className="text-body text-muted">
        Signed in as {name ? `${name} (${email})` : email}. The owner needs to approve this account
        before it can be used.
      </p>
    </>
  );
}

function CreateHousehold() {
  const [name, setName] = useState('Home');
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: createHousehold,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['household'] }),
    onError: (error) => reportError(error, { scope: 'auth.createHousehold', code: 'E1103' }),
  });

  return (
    <>
      <h1 className="text-heading">
        Set up your <b className="font-bold">household</b>
      </h1>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!create.isPending) create.mutate(name);
        }}
      >
        <Field label="Household name">
          {(id) => (
            <Input id={id} required value={name} onChange={(e) => setName(e.target.value)} />
          )}
        </Field>
        {create.isError && (
          <div role="alert" className="flex flex-col items-start">
            <p className="text-body text-danger">The household could not be created. Try again.</p>
            <ErrorCode code="E1103" />
          </div>
        )}
        <Button type="submit" disabled={create.isPending || !name.trim()}>
          Create household
        </Button>
      </form>
    </>
  );
}
