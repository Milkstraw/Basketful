// Spec 4.4 / screen 3: paste a link, fetch, review and correct the recipe,
// then save. A link already in the library offers "Open existing" or
// "Re-import" instead of a duplicate. #99: when a site refuses us, paste the
// page's text instead; the same preview follows, and nothing is fetched.
// #102: or choose a PDF. It is read on the device and only its text is sent,
// down the same path as a paste.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ClipboardPaste,
  ExternalLink,
  FileText,
  ImageOff,
  Link2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { ErrorCode } from '@/components/ErrorCode';
import { Textarea } from '@/components/Textarea';
import { toastError } from '@/components/toastError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold } from '@/features/auth/AuthProvider';
import { fileNameTitle } from '@/lib/pdfText';
import { reportError } from '@/lib/report';
import { normalizeSourceUrl, sourceDomain } from '@/lib/urls';
import type { Json } from '@/types/database';
import { useCreateRecipe, versionPayload, type ImportFields } from './api';
import { saveErrorCode, saveErrorMessage } from './saveErrors';
import { copyRecipeImage } from './images';
import {
  canPasteInstead,
  findExistingRecipe,
  FunctionError,
  importErrorCode,
  importErrorMessage,
  importRecipe,
  importText,
  postFunction,
  reimportRecipe,
  type ExistingRecipe,
  type ImportResult,
} from './importApi';
import { checkPdfFile, isPdfReaderFault, PdfError, pdfErrorMessage } from './pdfImport';
import { loadPdfReader } from './pdfLoader';
import type { PdfText } from './pdfRead';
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

/** The three import pages (#120): each has its own route. */
type ImportMode = 'link' | 'paste' | 'pdf';

type ImportRequest =
  | { kind: 'link'; url: string }
  | { kind: 'paste'; text: string; link: string | null }
  | { kind: 'pdf'; pdf: PdfText; fileName: string; link: string | null };

/**
 * Read a chosen PDF on the device. Every way it can fail is a PdfError, but
 * an abort: another PDF was chosen, or the person left the PDF page.
 */
async function readPdfFile({
  file,
  signal,
}: {
  file: File;
  signal: AbortSignal;
}): Promise<PdfText> {
  const problem = checkPdfFile(file);
  if (problem) throw new PdfError(problem);
  signal.throwIfAborted();
  let reader: Awaited<ReturnType<typeof loadPdfReader>>;
  try {
    reader = await loadPdfReader();
  } catch (error) {
    throw new PdfError('reader_unavailable', { cause: error });
  }
  signal.throwIfAborted();
  return reader.readPdf(file, signal);
}

export function ImportRecipePage({ mode }: { mode: ImportMode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const household = useHousehold();
  const create = useCreateRecipe();

  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  /** The source link typed with a paste or a PDF; a refused link arrives with its own. */
  const [sourceLink, setSourceLink] = useState(
    () => (location.state as { link?: string } | null)?.link ?? '',
  );
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Stops the PDF being read when another is chosen or the PDF page is left. */
  const pdfAbort = useRef<AbortController | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  /** Pasted text and a PDF fetch no image, and nothing found ends there. */
  const pasted = mode !== 'link';
  /** Bumped on each result, so the form re-mounts with it even when the URL is the same. */
  const [attempt, setAttempt] = useState(0);
  const [existing, setExisting] = useState<ExistingRecipe | null>(null);
  const [reimport, setReimport] = useState(false);
  const [index, setIndex] = useState(0);
  const [image, setImage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // The latest choice wins: a PDF chosen while another is read replaces it.
  const readPdf = useMutation({
    mutationFn: readPdfFile,
    // Read on the device: offline is no reason to wait.
    networkMode: 'always',
    // The app's own error report (queryClient.ts) takes only our faults, not
    // the person's file problems or a read stopped by choosing another PDF.
    meta: { reportError: isPdfReaderFault },
  });
  const stopReadingPdf = () => {
    pdfAbort.current?.abort();
    pdfAbort.current = null;
  };
  useEffect(() => stopReadingPdf, []);
  // The PDF page starts loading the reader when it opens, so the first PDF
  // chosen reads quickly; the other pages never load it.
  useEffect(() => {
    if (mode === 'pdf') void loadPdfReader().catch(() => {});
  }, [mode]);

  const fetchRecipe = useMutation({
    mutationFn: async (request: ImportRequest) => {
      let imported =
        request.kind === 'link'
          ? await importRecipe(request.url)
          : await importText(
              request.kind === 'paste' ? request.text : request.pdf.text,
              request.link,
            );
      if (request.kind === 'pdf') {
        // The PDF's own title, else the first line of its text, else its file
        // name. Only for a PDF of one recipe: with several, each keeps its own.
        const { pdf, fileName } = request;
        const [only] = imported.recipes;
        if (only && imported.recipes.length === 1) {
          imported = {
            ...imported,
            recipes: [{ ...only, title: pdf.title ?? only.title ?? fileNameTitle(fileName) }],
          };
        }
      }
      const links = request.kind === 'link' ? [request.url, imported.url] : [imported.url];
      const keys = links.map((l) => l && normalizeSourceUrl(l)).filter((k): k is string => !!k);
      const found = household.data
        ? await findExistingRecipe(household.data.household_id, [...new Set(keys)])
        : null;
      return { imported, found };
    },
    onSuccess: ({ imported, found }) => {
      setResult(imported);
      setAttempt((n) => n + 1);
      setExisting(found);
      setReimport(false);
      setIndex(0);
      // A paste or a PDF contacts no outside site, so no image preview either.
      setImage(pasted ? null : (imported.recipes[0]?.image ?? null));
    },
    onError: (error) =>
      reportError(error, { action: 'import recipe', code: importErrorCode(error) }),
  });

  /**
   * The import pages stand in for one another in history (#120): Back from
   * any of them, or from the recipe saved there, goes to where the person
   * came from, not to another import page.
   */
  const toLinkPage = () => navigate('/recipes/import', { replace: true });

  const choosePdf = (file: File | undefined) => {
    if (!file) return;
    setPdfFile(file);
    fetchRecipe.reset();
    setResult(null);
    setExisting(null);
    stopReadingPdf();
    const controller = new AbortController();
    pdfAbort.current = controller;
    readPdf.mutate({ file, signal: controller.signal });
  };

  const sourceLinkInvalid = !!sourceLink.trim() && !normalizeSourceUrl(sourceLink);

  const recipe = result?.recipes[index];

  const chooseRecipe = (i: number) => {
    setIndex(i);
    setImage(pasted ? null : (result?.recipes[i]?.image ?? null));
  };

  const importFields = (): ImportFields => ({
    source_url: result!.url,
    source_url_normalized: result!.url ? normalizeSourceUrl(result!.url) : null,
    source_domain: result!.url ? sourceDomain(result!.url) : null,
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
      const duplicate = (error as { code?: string }).code === '23505';
      const fromFunction = error instanceof FunctionError;
      toastError(
        duplicate ? 'E1206' : fromFunction ? importErrorCode(error) : saveErrorCode(error),
        duplicate
          ? 'This link is already in your library.'
          : fromFunction
            ? importErrorMessage(error)
            : saveErrorMessage(error),
        error,
        { action: reimport ? 'reimport recipe' : 'save imported recipe' },
      );
      setSaving(false);
    }
  };

  const nothingPasted = pasted && recipe?.confidence === 'none';
  const pdfReady = mode === 'pdf' && readPdf.isSuccess && !!pdfFile;
  /** Why the chosen PDF cannot be read, with its code (#115); anything unforeseen is E1499. */
  const pdfFailure = readPdf.isError
    ? readPdf.error instanceof PdfError
      ? readPdf.error
      : new PdfError('damaged', { cause: readPdf.error })
    : null;
  const showForm = recipe && (!existing || reimport) && !nothingPasted;
  const busy = fetchRecipe.isPending || !household.data;

  const sourceLinkField = (
    <Field
      label="Source link (optional)"
      error={sourceLinkInvalid ? 'That does not look like a web link.' : undefined}
    >
      {(id, invalid) => (
        <Input
          id={id}
          type="url"
          inputMode="url"
          placeholder="https://…"
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          value={sourceLink}
          onChange={(e) => setSourceLink(e.target.value)}
        />
      )}
    </Field>
  );

  const addByHand = (
    <Button variant="surface" className={noticeButton} asChild>
      <Link to="/recipes/new">Add by hand</Link>
    </Button>
  );

  return (
    <>
      <TopBar back />
      <div className="my-5">
        <p className="text-eyebrow text-muted">Import</p>
        <h1 className="text-heading">
          {mode === 'link' ? (
            <>
              From a <b className="font-bold">link</b>
            </>
          ) : mode === 'paste' ? (
            <>
              From pasted <b className="font-bold">text</b>
            </>
          ) : (
            <>
              From a <b className="font-bold">PDF</b>
            </>
          )}
        </h1>
      </div>

      {/* Outside the form, so "Choose a PDF" opens the picker straight from its tap. */}
      {mode === 'pdf' && (
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          aria-label="PDF file"
          data-testid="pdf-input"
          onChange={(e) => {
            choosePdf(e.target.files?.[0]);
            // The same file chosen again is read again.
            e.target.value = '';
          }}
        />
      )}
      <div className="flex flex-col gap-6">
        {mode === 'pdf' ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!pdfReady || sourceLinkInvalid || fetchRecipe.isPending) return;
              fetchRecipe.mutate({
                kind: 'pdf',
                pdf: readPdf.data,
                fileName: pdfFile.name,
                link: sourceLink.trim() || null,
              });
            }}
          >
            <p className="text-row text-muted">
              Choose a recipe saved as a PDF. It is read on this device, and only its text is sent.
            </p>
            <Button
              type="button"
              variant="surface"
              disabled={fetchRecipe.isPending}
              onClick={() => fileInput.current?.click()}
            >
              <FileText />
              {pdfFile ? 'Choose another PDF' : 'Choose a PDF'}
            </Button>
            {pdfFile && (
              <p className="text-row break-words" aria-live="polite">
                <b className="font-bold">{pdfFile.name}</b>
                {readPdf.isPending && <span className="text-muted"> · Reading the PDF…</span>}
              </p>
            )}
            {sourceLinkField}
            <Button type="submit" disabled={!pdfReady || sourceLinkInvalid || busy}>
              <FileText />
              {fetchRecipe.isPending ? 'Reading the recipe…' : 'Get recipe'}
            </Button>
            <Button
              type="button"
              variant="link"
              disabled={fetchRecipe.isPending}
              onClick={toLinkPage}
            >
              Import from a link instead
            </Button>
            <Button variant="link" asChild>
              <Link to="/recipes/new">Add by hand instead</Link>
            </Button>
          </form>
        ) : mode === 'paste' ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim() || sourceLinkInvalid || fetchRecipe.isPending) return;
              fetchRecipe.mutate({ kind: 'paste', text, link: sourceLink.trim() || null });
            }}
          >
            <p className="text-row text-muted">
              On the recipe page, select from the title to the last step, copy it, and paste it
              here.
            </p>
            <Field label="Recipe text">
              {(id) => (
                <Textarea
                  id={id}
                  rows={10}
                  required
                  autoFocus
                  placeholder={'Lentil Soup\nIngredients\n1 cup lentils\nInstructions\nSimmer.'}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              )}
            </Field>
            {sourceLinkField}
            <Button type="submit" disabled={!text.trim() || sourceLinkInvalid || busy}>
              <ClipboardPaste />
              {fetchRecipe.isPending ? 'Reading the text…' : 'Get recipe'}
            </Button>
            <Button
              type="button"
              variant="link"
              disabled={fetchRecipe.isPending}
              onClick={toLinkPage}
            >
              Import from a link instead
            </Button>
            <Button variant="link" asChild>
              <Link to="/recipes/new">Add by hand instead</Link>
            </Button>
          </form>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim() && !fetchRecipe.isPending) {
                fetchRecipe.mutate({ kind: 'link', url: url.trim() });
              }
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
            <Button type="submit" disabled={!url.trim() || busy}>
              <Link2 />
              {fetchRecipe.isPending ? 'Reading the page…' : 'Get recipe'}
            </Button>
            <Button variant="link" asChild>
              <Link to="/recipes/new">Add by hand instead</Link>
            </Button>
          </form>
        )}

        {mode === 'pdf' && pdfFailure && (
          <Notice>
            <p>{pdfErrorMessage(pdfFailure.code)}</p>
            <ErrorCode
              key={readPdf.submittedAt}
              code={pdfFailure.errorCode}
              // Our faults only: the person's own file problems need no detail.
              cause={isPdfReaderFault(pdfFailure) ? pdfFailure.cause : undefined}
            />
            {pdfFailure.code === 'reader_unavailable' ? (
              // After a deploy the reader this page was built with is gone:
              // only a reload, onto the new build, brings it back.
              <Button
                variant="surface"
                className={noticeButton}
                onClick={() => window.location.reload()}
              >
                Reload
              </Button>
            ) : (
              addByHand
            )}
          </Notice>
        )}

        {fetchRecipe.isError && (
          <Notice>
            <p>{importErrorMessage(fetchRecipe.error)}</p>
            <ErrorCode
              key={fetchRecipe.submittedAt}
              code={importErrorCode(fetchRecipe.error)}
              // Each function error has its own code; only the unforeseen needs its words.
              cause={fetchRecipe.error instanceof FunctionError ? undefined : fetchRecipe.error}
            />
            <div className="flex flex-wrap gap-2">
              {mode === 'link' && canPasteInstead(fetchRecipe.error) && (
                <Button
                  variant="surface"
                  className={noticeButton}
                  onClick={() =>
                    navigate('/recipes/import/paste', {
                      replace: true,
                      state: { link: url.trim() },
                    })
                  }
                >
                  Paste the recipe instead
                </Button>
              )}
              {addByHand}
            </div>
          </Notice>
        )}

        {fetchRecipe.isPending && <Skeleton className="h-64" />}

        {result && recipe && !fetchRecipe.isPending && (
          <>
            {existing && !reimport && !nothingPasted && (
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
                  {mode === 'pdf'
                    ? 'The recipe was read from the PDF. Check every field.'
                    : mode === 'paste'
                      ? 'The recipe was read from the pasted text. Check every field.'
                      : 'This page had no recipe data, so the recipe was guessed from its layout. Check every field.'}
                </p>
              </Notice>
            )}
            {nothingPasted && (
              <Notice>
                <p>
                  {mode === 'pdf'
                    ? 'No recipe was found in that text. Add it by hand instead.'
                    : 'No recipe was found in that text. Copy from the ingredients to the last step, or add it by hand.'}
                </p>
                {addByHand}
              </Notice>
            )}
            {recipe.confidence === 'none' && !pasted && (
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
                {result.url && (
                  <a
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-12 items-center gap-2 text-row text-muted"
                  >
                    <ExternalLink className="size-4" />
                    {sourceDomain(result.url)}
                  </a>
                )}
                <ImagePicker url={image} onChange={setImage} />
                <RecipeForm
                  key={`${attempt}#${index}`}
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
