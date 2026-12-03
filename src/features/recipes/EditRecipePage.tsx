// Spec 4.6 / screen 5: /recipes/:id/edit?version=. The form opens prefilled
// from the version being viewed. An unlocked original written by this user
// offers "Update original"; every edit offers "Save as our version", which
// creates or updates the household variant.
import { ImageOff } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { EmptyState } from '@/components/EmptyState';
import { ErrorCode } from '@/components/ErrorCode';
import { toastError } from '@/components/toastError';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/AuthProvider';
import { overridesFrom } from '@/features/tagging/selection';
import { structuredFromSnapshot } from '@/features/tagging/snapshot';
import { useIngredients, useRecipe, useSaveVersion, useViewPref } from './detailApi';
import { saveErrorCode, saveErrorMessage } from './saveErrors';
import { PhotoField } from './PhotoField';
import { RecipeForm, type FormAction, type RecipeFormValues } from './RecipeForm';
import { existingVariant, pickVersion, saveKinds, versionLabel, type SaveKind } from './versions';

const LABEL: Record<SaveKind, string> = {
  original: 'Update original',
  variant: 'Save as our version',
};

export function EditRecipePage() {
  const { id = '' } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const session = useSession();
  const recipe = useRecipe(id);
  const pref = useViewPref(id);
  const save = useSaveVersion(id);

  const data = recipe.data;
  const version = data
    ? pickVersion(data.versions, {
        queryVersionId: search.get('version'),
        prefVersionId: pref.data,
        userId: session?.user.id,
      })
    : undefined;
  const ingredients = useIngredients(version?.id);
  const structured = useMemo(() => structuredFromSnapshot(data?.import_snapshot), [data]);

  if (recipe.isPending || pref.isPending || (version && ingredients.isPending)) {
    return (
      <>
        <TopBar back />
        <div className="mt-5 flex flex-col gap-4">
          <Skeleton className="h-12" />
          <Skeleton className="h-64" />
        </div>
      </>
    );
  }
  // A curated Basketful recipe is read-only; its copy is the one to edit.
  if (recipe.isError || ingredients.isError || !data || !version || !data.household_id) {
    return (
      <>
        <TopBar back />
        <div className="mt-5">
          <EmptyState
            icon={<ImageOff />}
            action={(recipe.isError || ingredients.isError) && <ErrorCode code="E1210" />}
          >
            This recipe could not be loaded.
          </EmptyState>
        </div>
      </>
    );
  }

  const kinds = saveKinds(version, session?.user.id);
  const actions: FormAction[] = kinds.map((kind) => ({ id: kind, label: LABEL[kind] }));

  const onSubmit = (values: RecipeFormValues, actionId: string) => {
    if (!session) return;
    const kind = actionId as SaveKind;
    const overwritten = kind === 'original' ? version : existingVariant(data.versions);
    // A tag the user removed stays removed even if this edit no longer detects it.
    const kept = new Set(values.tags.map((t) => t.tag_id));
    const suppressed = data.tags
      .filter((t) => t.is_suppressed && !kept.has(t.tag_id))
      .map(({ tag_id, source, is_suppressed }) => ({ tag_id, source, is_suppressed }));

    save.mutate(
      {
        kind,
        userId: session.user.id,
        from: version,
        expectedUpdatedAt: overwritten?.updated_at ?? null,
        values,
        tags: [...values.tags, ...suppressed],
      },
      {
        onSuccess: () => {
          toast.success(kind === 'original' ? 'Original updated' : 'Saved as our version');
          navigate(`/recipes/${id}`, { replace: true });
        },
        onError: (error) => {
          toastError(saveErrorCode(error), saveErrorMessage(error), error, {
            action: `save ${kind}`,
          });
        },
      },
    );
  };

  return (
    <>
      <TopBar back />
      <div className="my-5">
        <p className="text-eyebrow text-muted">Editing {versionLabel(version).toLowerCase()}</p>
        <h1 className="text-heading">
          Edit <b className="font-bold">recipe</b>
        </h1>
        {kinds.length === 1 && version.kind === 'original' && (
          <p className="mt-2 text-row text-muted">
            {version.is_locked
              ? 'The imported original stays as it is. Your changes become our version.'
              : 'Changes become our version; the original stays as its author wrote it.'}
          </p>
        )}
      </div>
      <div className="mb-6">
        <PhotoField
          recipeId={data.id}
          householdId={data.household_id}
          imagePath={data.image_path}
        />
      </div>
      <RecipeForm
        key={version.id}
        initial={{
          title: version.title,
          servings: version.servings,
          prepMinutes: version.prep_minutes,
          cookMinutes: version.cook_minutes,
          ingredientRows: ingredients.data,
          instructions: version.instructions,
          notes: version.notes,
        }}
        initialOverrides={overridesFrom(data.tags)}
        structured={structured}
        householdId={data.household_id}
        actions={actions}
        pending={save.isPending}
        onSubmit={onSubmit}
      />
    </>
  );
}
