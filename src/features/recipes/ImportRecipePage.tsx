// Spec 4.4 / screen 3: paste a link, fetch, review and correct the recipe,
// then save. A link already in the library offers "Open existing" or
// "Re-import" instead of a duplicate.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ExternalLink, ImageOff, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold } from '@/features/auth/AuthProvider';
import { reportError } from '@/lib/report';
import { normalizeSourceUrl, sourceDomain } from '@/lib/urls';
import type { Json } from '@/types/database';
import { useCreateRecipe, versionPayload, type ImportFields } from './api';
import { saveErrorMessage } from './saveErrors';
import { copyRecipeImage } from './images';
import {
  findExistingRecipe,
  importErrorMessage,
  importRecipe,
  postFunction,
  reimportRecipe,
  type ExistingRecipe,
  type ImportResult,
} from './importApi';
import { Field, RecipeForm, type RecipeFormValues } from './RecipeForm';

/** The image as a same-origin blob URL: the site's own URL is never displayed (spec 4.4a). */
function useImagePreview(url: string | null) {
  const query = useQuery({
    queryKey: ['image-preview', url],
    enabled: !!url,
    staleTime: Infinity,
    retry: false,
    queryFn: async () =>
      URL.createObjectURL(await (await postFunction('fetch-image', { url })).blob()),
  });
  const objectUrl = query.data;
  useEffect(() => () => void (objectUrl && URL.revokeObjectURL(objectUrl)), [objectUrl]);
  return query;
}

function ImagePicker({
  url,
  onChange,
}: {
  url: string | null;
  onChange: (url: string | null) => void;
}) {
  const preview = useImagePreview(url);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  return (
    <section className="flex flex-col gap-3">
      <div className="aspect-[4/3] overflow-hidden rounded-card bg-sand">
        {url && preview.data ? (
          <img src={preview.data} alt="" className="size-full object-cover" />
        ) : url && preview.isPending ? (
          <Skeleton className="size-full" />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 text-muted">
            <ImageOff className="size-8" />
            <p className="text-row">
              {url ? 'That image could not be loaded.' : 'No image. Add a photo later.'}
            </p>
          </div>
        )}
      </div>

      {editing ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!normalizeSourceUrl(draft)) return;
            onChange(draft.trim());
            setEditing(false);
          }}
        >
          <Input
            aria-label="Image link"
            inputMode="url"
            placeholder="https://…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoFocus
          />
          <Button type="submit" disabled={!normalizeSourceUrl(draft)}>
            Use
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="surface" onClick={() => setEditing(true)}>
            Use a different image
          </Button>
          {url && (
            <Button type="button" variant="ghost" onClick={() => onChange(null)}>
              No image
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex gap-3 rounded-card border border-warn-line bg-surface p-4 text-row"
    >
      <AlertTriangle className="size-5 shrink-0 text-warn" />
      {/* items-start: a button stays the width of its label under the message,
          rather than stretching across the box with its label centred (#100). */}
      <div className="flex min-w-0 flex-col items-start gap-3">{children}</div>
    </div>
  );
}

/**
 * A light button inside a Notice. The surface variant is the box's own white,
 * so it vanished into it; sand stands off it in both themes (#100).
 */
const noticeButton = 'bg-sand hover:bg-sand/70';

export function ImportRecipePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const household = useHousehold();
  const create = useCreateRecipe();

  const [url, setUrl] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [existing, setExisting] = useState<ExistingRecipe | null>(null);
  const [reimport, setReimport] = useState(false);
  const [index, setIndex] = useState(0);
  const [image, setImage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fetchRecipe = useMutation({
    mutationFn: async (link: string) => {
      const imported = await importRecipe(link);
      const keys = [normalizeSourceUrl(link), normalizeSourceUrl(imported.url)].filter(
        (k): k is string => !!k,
      );
      const found = household.data
        ? await findExistingRecipe(household.data.household_id, [...new Set(keys)])
        : null;
      return { imported, found };
    },
    onSuccess: ({ imported, found }) => {
      setResult(imported);
      setExisting(found);
      setReimport(false);
      setIndex(0);
      setImage(imported.recipes[0]?.image ?? null);
    },
    onError: (error) => reportError(error, { action: 'import recipe' }),
  });

  const recipe = result?.recipes[index];

  const chooseRecipe = (i: number) => {
    setIndex(i);
    setImage(result?.recipes[i]?.image ?? null);
  };

  const importFields = (): ImportFields => ({
    source_url: result!.url,
    source_url_normalized: normalizeSourceUrl(result!.url),
    source_domain: sourceDomain(result!.url),
    image_source_url: image,
    import_snapshot: (recipe?.snapshot ?? null) as Json,
    imported_at: new Date().toISOString(),
  });

  const finish = async (recipeId: string, title: string) => {
    const householdId = household.data!.household_id;
    const copied = image ? await copyRecipeImage({ householdId, recipeId, imageUrl: image }) : null;
    await queryClient.invalidateQueries({ queryKey: ['recipes'] });
    if (image && !copied) toast.warning(`Saved ${title} without its image. You can retry later.`);
    else toast.success(`Saved ${title}`);
    navigate(`/recipes/${recipeId}`, { replace: true });
  };

  const save = async (values: RecipeFormValues) => {
    if (!household.data || !result || saving) return;
    setSaving(true);
    try {
      if (reimport && existing) {
        await reimportRecipe({
          recipeId: existing.id,
          version: versionPayload(values),
          ingredients: values.ingredients,
          recipe: { ...importFields() },
        });
        await finish(existing.id, values.title);
      } else {
        const saved = await create.mutateAsync({
          householdId: household.data.household_id,
          ...values,
          importFields: importFields(),
        });
        await finish(saved.recipe_id, values.title);
      }
    } catch (error) {
      reportError(error, { action: reimport ? 'reimport recipe' : 'save imported recipe' });
      const duplicate = (error as { code?: string }).code === '23505';
      toast.error(duplicate ? 'This link is already in your library.' : saveErrorMessage(error));
      setSaving(false);
    }
  };

  const showForm = recipe && (!existing || reimport);

  return (
    <>
      <TopBar back />
      <div className="my-5">
        <p className="text-eyebrow text-muted">Import</p>
        <h1 className="text-heading">
          From a <b className="font-bold">link</b>
        </h1>
      </div>

      <div className="flex flex-col gap-6">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim() && !fetchRecipe.isPending) fetchRecipe.mutate(url.trim());
          }}
        >
          <Field label="Recipe link">
            {(id) => (
              <Input
                id={id}
                type="url"
                inputMode="url"
                required
                placeholder="https://…"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" disabled={!url.trim() || fetchRecipe.isPending || !household.data}>
            <Link2 />
            {fetchRecipe.isPending ? 'Reading the page…' : 'Get recipe'}
          </Button>
          <Button variant="link" asChild>
            <Link to="/recipes/new">Add by hand instead</Link>
          </Button>
        </form>

        {fetchRecipe.isError && (
          <Notice>
            <p>{importErrorMessage(fetchRecipe.error)}</p>
            <Button variant="surface" className={noticeButton} asChild>
              <Link to="/recipes/new">Add by hand</Link>
            </Button>
          </Notice>
        )}

        {fetchRecipe.isPending && <Skeleton className="h-64" />}

        {result && recipe && !fetchRecipe.isPending && (
          <>
            {existing && !reimport && (
              <Notice>
                <p>
                  <b className="font-bold">{existing.title}</b> is already in your library from this
                  link.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild>
                    <Link to={`/recipes/${existing.id}`}>Open existing</Link>
                  </Button>
                  <Button
                    variant="surface"
                    className={noticeButton}
                    onClick={() => setReimport(true)}
                  >
                    Re-import
                  </Button>
                </div>
              </Notice>
            )}

            {existing && reimport && (
              <Notice>
                <p>
                  Saving replaces the original of <b className="font-bold">{existing.title}</b>.
                  Your household's version is kept, and may now differ from the new original.
                </p>
              </Notice>
            )}

            {recipe.confidence === 'low' && (
              <Notice>
                <p>
                  This page had no recipe data, so the recipe was guessed from its layout. Check
                  every field.
                </p>
              </Notice>
            )}
            {recipe.confidence === 'none' && (
              <Notice>
                <p>No recipe was found on this page. Fill it in below; the link is kept.</p>
              </Notice>
            )}

            {result.recipes.length > 1 && (
              <div className="flex flex-col gap-2">
                <p className="text-label text-muted uppercase">
                  {result.recipes.length} recipes on this page
                </p>
                <div className="flex flex-wrap gap-2">
                  {result.recipes.map((r, i) => (
                    <Button
                      key={i}
                      size="sm"
                      variant={i === index ? 'default' : 'surface'}
                      aria-pressed={i === index}
                      onClick={() => chooseRecipe(i)}
                    >
                      {r.title ?? `Recipe ${i + 1}`}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {showForm && (
              <>
                <a
                  href={result.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 items-center gap-2 text-row text-muted"
                >
                  <ExternalLink className="size-4" />
                  {sourceDomain(result.url)}
                </a>
                <ImagePicker url={image} onChange={setImage} />
                <RecipeForm
                  key={`${result.url}#${index}`}
                  initial={{
                    title: recipe.title ?? '',
                    servings: recipe.servings,
                    prepMinutes: recipe.prepMinutes,
                    cookMinutes: recipe.cookMinutes,
                    ingredientLines: recipe.ingredients,
                    instructions: recipe.instructions,
                    notes: recipe.notes,
                  }}
                  structured={recipe}
                  householdId={household.data?.household_id}
                  submitLabel={reimport ? 'Replace original' : 'Save recipe'}
                  pending={saving}
                  disabled={!household.data}
                  onSubmit={save}
                />
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
