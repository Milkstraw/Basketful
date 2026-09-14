// Spec 4.3 manual entry: title, servings, times, ingredients with a parsed
// preview, instructions, notes, and tags. Saving creates the recipe, its
// original version, ingredients, and tags in one RPC.
import { useId, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { TopBar } from '@/app/AppShell';
import { Textarea } from '@/components/Textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useHousehold } from '@/features/auth/AuthProvider';
import { detectTags, type TagDef } from '@/features/tagging/detect';
import { tagRows, type Override } from '@/features/tagging/selection';
import { normalizeName, type AliasIndex } from '@/lib/ingredients/normalize';
import { parseIngredients } from '@/lib/ingredients/parse';
import { parseInstructions } from '@/lib/instructions';
import { reportError } from '@/lib/report';
import { useAliasIndex, useCreateRecipe, useTagVocabulary, type IngredientRow } from './api';
import { IngredientPreview } from './IngredientPreview';
import { TagPicker } from './TagPicker';

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-label text-muted uppercase">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

function normalizeRows(rows: IngredientRow[], aliases: AliasIndex | undefined): IngredientRow[] {
  return aliases ? rows.map((row) => ({ ...row, name: normalizeName(row.name, aliases) })) : rows;
}

function detectFor(title: string, rows: IngredientRow[], vocabulary: TagDef[] | undefined) {
  if (!vocabulary) return [];
  return detectTags({ title, ingredientNames: rows.map((r) => r.name) }, vocabulary);
}

function toNumber(value: string): number | null {
  const n = Number(value);
  return value.trim() === '' || !Number.isFinite(n) || n < 0 ? null : n;
}

function minutes(value: string): number | null {
  const n = toNumber(value);
  return n === null ? null : Math.round(n);
}

export function NewRecipePage() {
  const navigate = useNavigate();
  const household = useHousehold();
  const vocabulary = useTagVocabulary();
  const aliases = useAliasIndex();
  const create = useCreateRecipe();

  const [title, setTitle] = useState('');
  const [servings, setServings] = useState('');
  const [prep, setPrep] = useState('');
  const [cook, setCook] = useState('');
  const [ingredientText, setIngredientText] = useState('');
  const [rows, setRows] = useState<IngredientRow[]>([]);
  const [parsedText, setParsedText] = useState('');
  const [instructionText, setInstructionText] = useState('');
  const [notes, setNotes] = useState('');
  const [overrides, setOverrides] = useState<Record<string, Override>>({});

  // Re-parse on blur; corrections in the preview last until the text changes.
  const reparse = () => {
    if (ingredientText === parsedText) return rows;
    const next = parseIngredients(ingredientText);
    setRows(next);
    setParsedText(ingredientText);
    return next;
  };

  const detected = useMemo(
    () => detectFor(title, normalizeRows(rows, aliases.data), vocabulary.data),
    [title, rows, aliases.data, vocabulary.data],
  );

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!household.data || create.isPending) return;
    // The textarea may not have blurred yet; parse whatever is there now.
    const finalRows = normalizeRows(reparse(), aliases.data);
    create.mutate(
      {
        householdId: household.data.household_id,
        title: title.trim(),
        servings: toNumber(servings) || null,
        prepMinutes: minutes(prep),
        cookMinutes: minutes(cook),
        instructions: parseInstructions(instructionText),
        notes: notes.trim() || null,
        ingredients: finalRows,
        tags: tagRows(detectFor(title, finalRows, vocabulary.data), overrides),
      },
      {
        onSuccess: () => {
          toast.success(`Saved ${title.trim()}`);
          navigate('/recipes');
        },
        onError: (error) => {
          reportError(error, { action: 'create recipe' });
          toast.error('Could not save the recipe. Try again.');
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

      <form onSubmit={onSubmit} className="flex flex-col gap-6">
        <Field label="Title">
          {(id) => (
            <Input id={id} required value={title} onChange={(e) => setTitle(e.target.value)} />
          )}
        </Field>

        <div className="grid grid-cols-3 gap-3">
          <Field label="Servings">
            {(id) => (
              <Input
                id={id}
                inputMode="decimal"
                value={servings}
                onChange={(e) => setServings(e.target.value)}
              />
            )}
          </Field>
          <Field label="Prep min">
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                value={prep}
                onChange={(e) => setPrep(e.target.value)}
              />
            )}
          </Field>
          <Field label="Cook min">
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                value={cook}
                onChange={(e) => setCook(e.target.value)}
              />
            )}
          </Field>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Ingredients">
            {(id) => (
              <Textarea
                id={id}
                rows={8}
                placeholder={'2 cups flour\n1 tsp salt\nFor the glaze:\n1 cup powdered sugar'}
                value={ingredientText}
                onChange={(e) => setIngredientText(e.target.value)}
                onBlur={reparse}
              />
            )}
          </Field>
          <IngredientPreview rows={rows} onChange={setRows} />
        </div>

        <Field label="Instructions">
          {(id) => (
            <Textarea
              id={id}
              rows={8}
              placeholder={'One step per line.\nA line ending with ":" starts a section.'}
              value={instructionText}
              onChange={(e) => setInstructionText(e.target.value)}
            />
          )}
        </Field>

        <Field label="Notes">
          {(id) => (
            <Textarea id={id} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          )}
        </Field>

        <section className="flex flex-col gap-3">
          <h2 className="text-card-title">Tags</h2>
          {vocabulary.data ? (
            <TagPicker
              vocabulary={vocabulary.data}
              detected={detected}
              overrides={overrides}
              onChange={setOverrides}
            />
          ) : (
            <Skeleton className="h-24" />
          )}
        </section>

        <Button type="submit" disabled={!title.trim() || !household.data || create.isPending}>
          {create.isPending ? 'Saving…' : 'Save recipe'}
        </Button>
      </form>
    </>
  );
}
