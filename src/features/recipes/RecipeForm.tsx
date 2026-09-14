// Spec 4.3 recipe form: title, servings, times, ingredients with a parsed
// preview, instructions, notes, and tags. Shared by manual entry and the
// import preview, which prefills it from the page.
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Textarea } from '@/components/Textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { detectTags, type TagDef, type TagInput } from '@/features/tagging/detect';
import { tagRows, type Override } from '@/features/tagging/selection';
import type { TagRow } from '@/features/tagging/selection';
import { normalizeName, type AliasIndex } from '@/lib/ingredients/normalize';
import { parseIngredients } from '@/lib/ingredients/parse';
import { formatInstructions, parseInstructions, type Step } from '@/lib/instructions';
import { useAliasIndex, useTagVocabulary, type IngredientRow } from './api';
import { IngredientPreview } from './IngredientPreview';
import { TagPicker } from './TagPicker';

export interface RecipeFormValues {
  title: string;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  instructions: Step[];
  notes: string | null;
  ingredients: IngredientRow[];
  tags: TagRow[];
}

export interface RecipeFormInitial {
  title?: string;
  servings?: number | null;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  /** One line per ingredient, section headers included. */
  ingredientLines?: string[];
  instructions?: Step[];
  notes?: string | null;
}

/** Import structured data that feeds tag detection (spec 4.2 source 1). */
export type StructuredTags = Pick<
  TagInput,
  'keywords' | 'recipeCuisine' | 'recipeCategory' | 'suitableForDiet'
>;

export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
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

function detectFor(
  title: string,
  rows: IngredientRow[],
  vocabulary: TagDef[] | undefined,
  structured: StructuredTags | undefined,
): string[] {
  if (!vocabulary) return [];
  return detectTags({ title, ingredientNames: rows.map((r) => r.name), ...structured }, vocabulary);
}

function toNumber(value: string): number | null {
  const n = Number(value);
  return value.trim() === '' || !Number.isFinite(n) || n < 0 ? null : n;
}

function minutes(value: string): number | null {
  const n = toNumber(value);
  return n === null ? null : Math.round(n);
}

const text = (n: number | null | undefined) => (n == null ? '' : String(n));

export function RecipeForm({
  initial = {},
  structured,
  submitLabel = 'Save recipe',
  pending = false,
  disabled = false,
  onSubmit,
}: {
  initial?: RecipeFormInitial;
  structured?: StructuredTags;
  submitLabel?: string;
  pending?: boolean;
  disabled?: boolean;
  onSubmit: (values: RecipeFormValues) => void;
}) {
  const vocabulary = useTagVocabulary();
  const aliases = useAliasIndex();

  const initialIngredients = (initial.ingredientLines ?? []).join('\n');
  const [title, setTitle] = useState(initial.title ?? '');
  const [servings, setServings] = useState(text(initial.servings));
  const [prep, setPrep] = useState(text(initial.prepMinutes));
  const [cook, setCook] = useState(text(initial.cookMinutes));
  const [ingredientText, setIngredientText] = useState(initialIngredients);
  const [rows, setRows] = useState<IngredientRow[]>(() => parseIngredients(initialIngredients));
  const [parsedText, setParsedText] = useState(initialIngredients);
  const [instructionText, setInstructionText] = useState(
    formatInstructions(initial.instructions ?? []),
  );
  const [notes, setNotes] = useState(initial.notes ?? '');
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
    () => detectFor(title, normalizeRows(rows, aliases.data), vocabulary.data, structured),
    [title, rows, aliases.data, vocabulary.data, structured],
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || pending) return;
    // The textarea may not have blurred yet; parse whatever is there now.
    const finalRows = normalizeRows(reparse(), aliases.data);
    onSubmit({
      title: title.trim(),
      servings: toNumber(servings) || null,
      prepMinutes: minutes(prep),
      cookMinutes: minutes(cook),
      instructions: parseInstructions(instructionText),
      notes: notes.trim() || null,
      ingredients: finalRows,
      tags: tagRows(detectFor(title, finalRows, vocabulary.data, structured), overrides),
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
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

      <Button type="submit" disabled={!title.trim() || disabled || pending}>
        {pending ? 'Saving…' : submitLabel}
      </Button>
    </form>
  );
}
