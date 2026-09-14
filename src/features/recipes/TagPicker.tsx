// Spec 4.2 "Editing tags" and 12 "Chip": one chip picker per family. Detected
// tags are on; an absence-derived diet tag shows a dotted outline until tapped.
import { cn } from 'cn';
import type { TagDef } from '@/features/tagging/detect';
import { chipState, toggleTag, type Override } from '@/features/tagging/selection';

const FAMILIES: [TagDef['family'], string][] = [
  ['cuisine', 'Cuisine'],
  ['dish_type', 'Dish type'],
  ['protein', 'Protein'],
  ['diet', 'Diet'],
  ['other', 'Other'],
];

export function TagPicker({
  vocabulary,
  detected,
  overrides,
  onChange,
}: {
  vocabulary: TagDef[];
  detected: string[];
  overrides: Record<string, Override>;
  onChange: (next: Record<string, Override>) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      {FAMILIES.map(([family, label]) => {
        const tags = vocabulary.filter((t) => t.family === family);
        if (!tags.length) return null;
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
