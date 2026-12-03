// Spec 4.3 manual entry. Saving creates the recipe, its original version,
// ingredients, and tags in one RPC.
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { toastError } from '@/components/toastError';
import { useHousehold } from '@/features/auth/AuthProvider';
import { useCreateRecipe } from './api';
import { saveErrorCode, saveErrorMessage } from './saveErrors';
import { RecipeForm, type RecipeFormValues } from './RecipeForm';

export function NewRecipePage() {
  const navigate = useNavigate();
  const household = useHousehold();
  const create = useCreateRecipe();

  const save = (values: RecipeFormValues) => {
    if (!household.data) return;
    create.mutate(
      { householdId: household.data.household_id, ...values },
      {
        onSuccess: (saved) => {
          toast.success(`Saved ${values.title}`);
          navigate(`/recipes/${saved.recipe_id}`, { replace: true });
        },
        onError: (error) => {
          toastError(saveErrorCode(error), saveErrorMessage(error), error, {
            action: 'create recipe',
          });
        },
      },
    );
  };

  return (
    <>
      <TopBar back />
      <div className="my-5">
        <p className="text-eyebrow text-muted">Add by hand</p>
        <h1 className="text-heading">
          New <b className="font-bold">recipe</b>
        </h1>
      </div>
      <RecipeForm
        householdId={household.data?.household_id}
        onSubmit={save}
        pending={create.isPending}
        disabled={!household.data}
      />
    </>
  );
}
