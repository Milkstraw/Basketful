// Spec 5: a signed-in account with no household. Pending accounts wait for
// the owner; approved ones name and create their own household.
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LogoMark } from '@/components/LogoMark';
import { Field } from '@/features/recipes/RecipeForm';
import { reportError } from '@/lib/report';
import { createHousehold, signOut, useApproval, useSession } from './AuthProvider';

export function NoHouseholdPage() {
  const email = useSession()?.user.email;
  const approval = useApproval();
  if (approval.isPending) return null;
  if (approval.isError) throw approval.error;

  return (
    <main className="mx-auto flex min-h-dvh max-w-[720px] flex-col justify-center gap-6 px-6">
      <LogoMark size={44} />
      {approval.data ? (
        <CreateHousehold />
      ) : (
        <>
          <h1 className="text-heading">
            Waiting for <b className="font-bold">approval</b>
          </h1>
          <p className="text-body text-muted">
            Signed in as {email}. The owner needs to approve this account before it can be used.
          </p>
        </>
      )}
      <Button variant="surface" size="sm" className="self-start" onClick={() => signOut()}>
        Sign out
      </Button>
    </main>
  );
}

function CreateHousehold() {
  const [name, setName] = useState('Home');
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: createHousehold,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['household'] }),
    onError: (error) => reportError(error, { scope: 'auth.createHousehold' }),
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
          <p role="alert" className="text-body text-danger">
            The household could not be created. Try again.
          </p>
        )}
        <Button type="submit" disabled={create.isPending || !name.trim()}>
          Create household
        </Button>
      </form>
    </>
  );
}
