// Spec 4.3: the parsed ingredient textarea, shown beside it with inline
// correction of quantity, unit, name, and prep.
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import type { IngredientRow } from './api';
import { FORM_TEXT } from '@/components/formText';

const small = `h-10 rounded-[14px] px-3 ${FORM_TEXT}`;

export function IngredientPreview({
  rows,
  onChange,
  errors = {},
}: {
  rows: IngredientRow[];
  onChange: (rows: IngredientRow[]) => void;
  /** Keyed by row index; marks that row's name. Quantity and unit are never required. */
  errors?: Record<number, string>;
}) {
  if (!rows.length) return null;
  const update = (index: number, patch: Partial<IngredientRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <ol aria-label="Parsed ingredients" className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <li key={i} className="flex flex-col gap-2">
          {row.section && row.section !== rows[i - 1]?.section && (
            <p className="mt-2 text-label text-muted uppercase">{row.section}</p>
          )}
          <div className="grid grid-cols-[4rem_5rem_1fr] gap-2 rounded-thumb bg-blush/60 p-2">
            <Input
              aria-label={`Quantity for ${row.raw_text}`}
              inputMode="decimal"
              className={small}
              value={row.quantity ?? ''}
              onChange={(e) => {
                const value = e.target.value.trim();
                update(i, { quantity: value === '' || isNaN(+value) ? null : +value });
              }}
            />
            <Input
              aria-label={`Unit for ${row.raw_text}`}
              className={small}
              value={row.unit ?? ''}
              onChange={(e) => update(i, { unit: e.target.value.trim() || null })}
            />
            <Input
              aria-label={`Name for ${row.raw_text}`}
              className={small}
              aria-invalid={!!errors[i]}
              value={row.name}
              onChange={(e) => update(i, { name: e.target.value })}
            />
            {errors[i] && (
              <p role="alert" className="col-span-3 px-1 text-meta text-danger">
                {errors[i]}
              </p>
            )}
            <Input
              aria-label={`Prep for ${row.raw_text}`}
              placeholder="prep"
              className={`${small} col-span-3`}
              value={row.prep_note ?? ''}
              onChange={(e) => update(i, { prep_note: e.target.value || null })}
            />
            {(row.quantity_max !== null || row.is_optional) && (
              <div className="col-span-3 flex gap-2 px-1">
                {row.quantity_max !== null && (
                  <span className="text-meta text-muted">up to {row.quantity_max}</span>
                )}
                {row.is_optional && <Badge variant="optional">optional</Badge>}
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
