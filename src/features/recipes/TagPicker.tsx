// Spec 4.2 "Editing tags" and 12 "Chip": one chip picker per family. Detected
// tags are on; an absence-derived diet tag shows a dotted outline until tapped.
// The Other family also takes new household tags (spec 4.1).
import { cn } from 'cn';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { TagDef } from '@/features/tagging/detect';
import { chipState, toggleTag, type Override } from '@/features/tagging/selection';

const FAMILIES: [TagDef['family'], string][] = [
  ['cuisine', 'Cuisine'],
  ['dish_type', 'Dish type'],
  ['protein', 'Protein'],
  ['diet', 'Diet'],
  ['other', 'Other'],
];

function AddTag({ onAdd }: { onAdd: (label: string) => Promise<void> }) {
  const [label, setLabel] = useState('');
  const [pending, setPending] = useState(false);
  const add = async () => {
    if (!label.trim() || pending) return;
    setPending(true);
    try {
      await onAdd(label);
      setLabel('');
    } finally {
      setPending(false);
    }
  };
  // A div, not a form: this sits inside the recipe form, and Enter must not save the recipe.
  return (
    <div className="flex gap-2">
      <Input
        aria-label="New tag"
        placeholder="Add a tag, e.g. Date night"
        maxLength={40}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void add();
          }
        }}
      />
      <Button
        type="button"
        variant="surface"
        className="h-12 shrink-0"
        disabled={!label.trim() || pending}
        onClick={() => void add()}
      >
        <Plus /> Add
      </Button>
    </div>
  );
}

export function TagPicker({
  vocabulary,
  detected,
  overrides,
  onChange,
  onAddTag,
}: {
  vocabulary: TagDef[];
  detected: string[];
  overrides: Record<string, Override>;
  onChange: (next: Record<string, Override>) => void;
  /** Adds (or finds) a tag by name and turns it on. Without it, no Add field. */
  onAddTag?: (label: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-5">
      {FAMILIES.map(([family, label]) => {
        const tags = vocabulary.filter((t) => t.family === family);
        const canAdd = family === 'other' && !!onAddTag;
        if (!tags.length && !canAdd) return null;
        return (
          <fieldset key={family} className="flex flex-col gap-2">
            <legend className="mb-2 text-label text-muted uppercase">{label}</legend>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const state = chipState(tag.id, detected, overrides);
                const autoDiet = state === 'auto' && family === 'diet';
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={state !== 'off'}
                    title={autoDiet ? 'auto: tap to confirm' : undefined}
                    onClick={() =>
                      onChange(toggleTag(tag.id, family === 'diet', detected, overrides))
                    }
                    className={cn(
                      'min-h-10 rounded-chip border border-transparent px-4 py-2 text-[14px] font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                      state === 'off' && 'bg-surface text-ink',
                      state !== 'off' && !autoDiet && 'bg-ink text-surface',
                      autoDiet && 'border-dotted border-ink bg-surface text-ink',
                    )}
                  >
                    {tag.label}
                  </button>
                );
              })}
            </div>
            {canAdd && <AddTag onAdd={onAddTag} />}
            {family === 'diet' && (
              <p className="text-meta text-muted">
                Dotted diet tags are guessed from the ingredients. A household convenience, not an
                allergy guarantee.
              </p>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}
