// P3-05 "What's different" (PLAN.md 4.6, SHOULD): a side-by-side comparison
// of a variant against the original, stacked on phone (a plain grid that
// collapses to one column below md), added/removed/changed lines tinted.
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatAmount } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { ChangeStatus, VersionDiff } from './versionDiff';

const STATUS_BG: Record<ChangeStatus, string> = {
  added: 'bg-card-sage',
  removed: 'bg-blush text-muted line-through',
  changed: 'bg-card-yellow',
  unchanged: '',
};

function Column({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <p className="text-label text-muted uppercase">{title}</p>
      {children}
    </div>
  );
}

function Row({ status, children }: { status: ChangeStatus; children: React.ReactNode }) {
  return (
    <li className={cn('rounded-[12px] px-2.5 py-1.5 text-row', STATUS_BG[status])}>{children}</li>
  );
}

const FIELD_LABELS = {
  title: 'Title',
  servings: 'Servings',
  prepMinutes: 'Prep min',
  cookMinutes: 'Cook min',
  notes: 'Notes',
} as const;

export function VersionDiffSheet({
  open,
  onOpenChange,
  originalLabel,
  variantLabel,
  diff,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  originalLabel: string;
  variantLabel: string;
  diff: VersionDiff;
}) {
  const fields = (Object.keys(FIELD_LABELS) as (keyof typeof FIELD_LABELS)[])
    .map((key) => ({ label: FIELD_LABELS[key], change: diff[key] }))
    .filter((f) => f.change);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[85vh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>What's different</SheetTitle>
          <SheetDescription>
            {variantLabel} compared with the {originalLabel.toLowerCase()}.
          </SheetDescription>
        </SheetHeader>

        {fields.length > 0 && (
          <div className="flex flex-col gap-1.5 rounded-card bg-sand p-4">
            {fields.map(({ label, change }) => (
              <p key={label} className="text-row">
                <span className="text-label text-muted uppercase">{label}: </span>
                <span className="text-muted line-through">{String(change!.before ?? '—')}</span>
                {' → '}
                <span className="font-semibold">{String(change!.after ?? '—')}</span>
              </p>
            ))}
          </div>
        )}

        {diff.ingredients.length > 0 && (
          <div className="grid gap-5 md:grid-cols-2">
            <Column title={`Ingredients — ${originalLabel}`}>
              <ul className="flex flex-col gap-1.5">
                {diff.ingredients
                  .filter((c) => c.status !== 'added')
                  .map((c, i) => (
                    <Row key={i} status={c.status}>
                      {formatAmount(c.before!.quantity, c.before!.quantity_max, c.before!.unit)}{' '}
                      {c.before!.name}
                    </Row>
                  ))}
              </ul>
            </Column>
            <Column title={`Ingredients — ${variantLabel}`}>
              <ul className="flex flex-col gap-1.5">
                {diff.ingredients
                  .filter((c) => c.status !== 'removed')
                  .map((c, i) => (
                    <Row key={i} status={c.status}>
                      {formatAmount(c.after!.quantity, c.after!.quantity_max, c.after!.unit)}{' '}
                      {c.after!.name}
                    </Row>
                  ))}
              </ul>
            </Column>
          </div>
        )}

        {diff.instructions.length > 0 && (
          <div className="grid gap-5 md:grid-cols-2">
            <Column title={`Steps — ${originalLabel}`}>
              <ol className="flex flex-col gap-1.5">
                {diff.instructions
                  .filter((c) => c.status !== 'added')
                  .map((c) => (
                    <Row key={c.position} status={c.status}>
                      {c.position + 1}. {c.before!.text}
                    </Row>
                  ))}
              </ol>
            </Column>
            <Column title={`Steps — ${variantLabel}`}>
              <ol className="flex flex-col gap-1.5">
                {diff.instructions
                  .filter((c) => c.status !== 'removed')
                  .map((c) => (
                    <Row key={c.position} status={c.status}>
                      {c.position + 1}. {c.after!.text}
                    </Row>
                  ))}
              </ol>
            </Column>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
