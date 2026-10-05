// Spec 4.3 recipe form: title, servings, times, ingredients with a parsed
// preview, instructions, notes, and tags. Shared by manual entry, the import
// preview (prefilled from the page), and edit (prefilled from a version).
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Textarea } from '@/components/Textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { detectTags, type TagDef, type TagInput } from '@/features/tagging/detect';
import { useCatalog } from '@/features/settings/catalogApi';
import { chipState, tagRows, type Override } from '@/features/tagging/selection';
import type { TagRow } from '@/features/tagging/selection';
import { hasSizeOrPackaging, normalizeName, type AliasIndex } from '@/lib/ingredients/normalize';
import { parseIngredients } from '@/lib/ingredients/parse';
import { checkNote, checkRecipe } from '@/lib/ingredients/recipeCheck';
import { formatInstructions, parseInstructions, type Step } from '@/lib/instructions';
import { toast } from 'sonner';
import { findExistingTag } from '@/features/tagging/custom';
import { reportError } from '@/lib/report';
import { useAliasIndex, useCreateTag, useTagVocabulary, type IngredientRow } from './api';
import { usePlanDefaults } from './detailApi';
import { IngredientPreview } from './IngredientPreview';
import { validate } from './recipeValidation';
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
  /** Saved rows (edit): shown as-is, inline corrections included, until the text changes. */
  ingredientRows?: IngredientRow[];
  instructions?: Step[];
  notes?: string | null;
}

/** Import structured data that feeds tag detection (spec 4.2 source 1). */
export type StructuredTags = Pick<
  TagInput,
  'keywords' | 'recipeCuisine' | 'recipeCategory' | 'suitableForDiet'
>;

export interface FormAction {
  id: string;
  label: string;
  variant?: 'default' | 'surface';
}

export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: (id: string, invalid: boolean) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-label text-muted uppercase">
        {label}
      </label>
      {children(id, !!error)}
      {error && (
        <p id={`${id}-error`} className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Textarea text for saved rows: their raw lines, with a "Section:" line where a section starts. */
function rowsToText(rows: IngredientRow[]): string {
  const lines: string[] = [];
  rows.forEach((row, i) => {
    if (row.section && row.section !== rows[i - 1]?.section) lines.push(`${row.section}:`);
    lines.push(row.raw_text);
  });
  return lines.join('\n');
}

// A name that starts with a size or packaging word ("medium carrot", "small bunch
// cilantro") is saved as the recipe wrote it. The catalog keeps such names as
// aliases of the plain one so the grocery list can merge them (#83); applying
// them here would turn "4 medium carrots" into "4 carrot" on the recipe page.
const NO_ALIASES: AliasIndex = new Map();

function normalizeRows(rows: IngredientRow[], aliases: AliasIndex | undefined): IngredientRow[] {
  if (!aliases) return rows;
  return rows.map((row) => ({
    ...row,
    name: normalizeName(row.name, hasSizeOrPackaging(row.name) ? NO_ALIASES : aliases),
  }));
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
  initialOverrides,
  householdId,
  structured,
  submitLabel = 'Save recipe',
  actions,
  pending = false,
  disabled = false,
  onSubmit,
}: {
  initial?: RecipeFormInitial;
  /** The recipe's existing tag choices (edit). */
  initialOverrides?: Record<string, Override>;
  /** Where new Other tags are created. Without it the tag picker has no Add field. */
  householdId?: string;
  structured?: StructuredTags;
  submitLabel?: string;
  /** Several save buttons (edit: "Update original", "Save as our version"). Enter uses the first. */
  actions?: FormAction[];
  pending?: boolean;
  disabled?: boolean;
  onSubmit: (values: RecipeFormValues, actionId: string) => void;
}) {
  const vocabulary = useTagVocabulary();
  const aliases = useAliasIndex();
  const createTag = useCreateTag();
  // A page giving both metric and US amounts is read in the units this user chose
  // (spec 4.7). Lines with one amount are stored as written either way.
  const system = usePlanDefaults(householdId).data?.unitSystem ?? 'us';

  const initialIngredients = initial.ingredientRows
    ? rowsToText(initial.ingredientRows)
    : (initial.ingredientLines ?? []).join('\n');
  const [title, setTitle] = useState(initial.title ?? '');
  const [servings, setServings] = useState(text(initial.servings));
  const [prep, setPrep] = useState(text(initial.prepMinutes));
  const [cook, setCook] = useState(text(initial.cookMinutes));
  const [ingredientText, setIngredientText] = useState(initialIngredients);
  const [rows, setRows] = useState<IngredientRow[]>(
    () => initial.ingredientRows ?? parseIngredients(initialIngredients, system),
  );
  const [parsedText, setParsedText] = useState(initialIngredients);
  const [instructionText, setInstructionText] = useState(
    formatInstructions(initial.instructions ?? []),
  );
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [overrides, setOverrides] = useState<Record<string, Override>>(initialOverrides ?? {});

  // Re-parse on blur; corrections in the preview last until the text changes.
  const reparse = () => {
    if (ingredientText === parsedText) return rows;
    const next = parseIngredients(ingredientText, system);
    setRows(next);
    setParsedText(ingredientText);
    return next;
  };

  // The setting loads a beat after the first parse, so re-read the text once it
  // arrives, while it is still the text these rows came from. An edit starts from
  // rows already saved, corrections included; those are never re-parsed here.
  const [parsedSystem, setParsedSystem] = useState(system);
  if (system !== parsedSystem) {
    setParsedSystem(system);
    if (!initial.ingredientRows && ingredientText === parsedText) {
      setRows(parseIngredients(ingredientText, system));
    }
  }

  const detected = useMemo(
    () => detectFor(title, normalizeRows(rows, aliases.data), vocabulary.data, structured),
    [title, rows, aliases.data, vocabulary.data, structured],
  );

  // #84: ingredients the steps never mention, and names that look broken. Advice
  // only; it follows every edit to a line or a step.
  const catalog = useCatalog(householdId);
  const note = useMemo(
    () => checkNote(checkRecipe(parseInstructions(instructionText), rows, catalog.data ?? [])),
    [instructionText, rows, catalog.data],
  );

  // Spec 4.1: a typed tag that already exists (any family) is selected, not copied into Other.
  const addTag = async (label: string) => {
    if (!vocabulary.data || !householdId) return;
    try {
      const tag =
        findExistingTag(label, vocabulary.data) ??
        (await createTag.mutateAsync({ householdId, label }));
      setOverrides((current) =>
        chipState(tag.id, detected, current) === 'off' ? { ...current, [tag.id]: 'user' } : current,
      );
    } catch (error) {
      reportError(error, { action: 'create tag' });
      toast.error('Could not add that tag. Try again.');
    }
  };

  const buttons = actions ?? [{ id: 'save', label: submitLabel }];
  const primary = buttons[0]!;
  // After a blocked submit the marks follow the values live, so fixing a field clears it.
  const [blocked, setBlocked] = useState(0);
  const errors = blocked ? validate({ title, ingredients: rows }) : {};
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!blocked) return;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    first?.scrollIntoView({ block: 'center' });
    first?.focus();
  }, [blocked]);
  const showBottomRow = buttons.length > 1;

  const submitWith = (actionId: string) => {
    if (disabled || pending) return;
    // The textarea may not have blurred yet; parse whatever is there now.
    const finalRows = normalizeRows(reparse(), aliases.data);
    const found = validate({ title, ingredients: finalRows });
    if (found.title || found.rows) {
      setBlocked((n) => n + 1);
      return;
    }
    onSubmit(
      {
        title: title.trim(),
        servings: toNumber(servings) || null,
        prepMinutes: minutes(prep),
        cookMinutes: minutes(cook),
        instructions: parseInstructions(instructionText),
        notes: notes.trim() || null,
        ingredients: finalRows,
        tags: tagRows(detectFor(title, finalRows, vocabulary.data, structured), overrides),
      },
      actionId,
    );
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    submitWith(primary.id);
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-6">
      {/* Stuck to the top, not the bottom: the pill nav owns the bottom (spec 12). */}
      <div className="sticky top-0 z-10 -mx-1 bg-bg-top px-1 pb-2">
        <Button type="submit" className="w-full" disabled={disabled || pending}>
          {pending ? 'Saving…' : primary.label}
        </Button>
      </div>

      <Field label="Title" error={errors.title}>
        {(id, invalid) => (
          <Input
            id={id}
            aria-invalid={invalid}
            aria-describedby={invalid ? `${id}-error` : undefined}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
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
        <IngredientPreview rows={rows} onChange={setRows} errors={errors.rows} />
      </div>

      {note.length > 0 && (
        <div
          role="status"
          className="flex flex-col gap-1.5 rounded-card border border-warn-line bg-surface p-4 text-row"
        >
          {note.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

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
            onAddTag={householdId ? addTag : undefined}
          />
        ) : (
          <Skeleton className="h-24" />
        )}
      </section>

      {showBottomRow && (
        <div className="flex flex-col gap-3">
          {buttons.map((action, i) => (
            <Button
              key={action.id}
              type="button"
              variant={action.variant ?? (i === 0 ? 'default' : 'surface')}
              disabled={disabled || pending}
              onClick={() => submitWith(action.id)}
            >
              {pending ? 'Saving…' : action.label}
            </Button>
          ))}
        </div>
      )}
    </form>
  );
}
