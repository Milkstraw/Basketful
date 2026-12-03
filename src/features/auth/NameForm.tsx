// #70: the one name form, used on the waiting screen, the one-time step in
// AuthGate, and Settings > Your name.
import { useState } from 'react';
import { ErrorCode } from '@/components/ErrorCode';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/features/recipes/RecipeForm';
import { DISPLAY_NAME_ERRORS, normalizeDisplayName } from '@/lib/displayName';
import { useSaveProfile } from './profileApi';

export function NameForm({
  initial = '',
  onSaved,
  onSaveError,
}: {
  initial?: string;
  onSaved?: () => void;
  /** Settings toasts instead; elsewhere the failure shows under the button. */
  onSaveError?: () => void;
}) {
  const [name, setName] = useState(initial);
  const [problem, setProblem] = useState<string>();
  const save = useSaveProfile();

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (save.isPending) return;
        const result = normalizeDisplayName(name);
        if (!result.ok) return setProblem(DISPLAY_NAME_ERRORS[result.reason]);
        setProblem(undefined);
        setName(result.value);
        save.mutate(result.value, { onSuccess: onSaved, onError: onSaveError });
      }}
    >
      <Field label="Your name" error={problem}>
        {(id, invalid) => (
          <Input
            id={id}
            value={name}
            autoComplete="given-name"
            aria-invalid={invalid}
            aria-describedby={invalid ? `${id}-error` : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
      {save.isError && !onSaveError && (
        <div role="alert" className="flex flex-col items-start">
          <p className="text-body text-danger">The name could not be saved. Try again.</p>
          <ErrorCode code="E1104" />
        </div>
      )}
      <Button type="submit" className="self-start" disabled={save.isPending}>
        Save name
      </Button>
    </form>
  );
}
