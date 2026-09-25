// REL-03: the release notes as a bottom sheet, one block per release, newest
// first. Shared by the card after an update and the history in Settings.
import { Sparkles, Wrench, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { Release } from '@/lib/releases';

// Release dates are calendar days, not instants: read and print them in UTC so
// no time zone moves one onto the day before.
function formatDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function Items({ label, Icon, items }: { label: string; Icon: LucideIcon; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="flex items-center gap-1.5 text-label text-muted uppercase">
        <Icon className="size-4" aria-hidden /> {label}
      </h4>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item} className="text-body text-ink">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReleaseList({ releases }: { releases: Release[] }) {
  return (
    <div className="flex flex-col gap-6">
      {releases.map((release) => (
        <section
          key={release.version}
          aria-label={`Version ${release.version}`}
          className="flex flex-col gap-3"
        >
          <h3 className="flex items-baseline justify-between gap-3">
            <span className="text-card-title">Version {release.version}</span>
            <span className="text-meta text-muted">{formatDate(release.date)}</span>
          </h3>
          <Items label="New" Icon={Sparkles} items={release.new} />
          <Items label="Fixed" Icon={Wrench} items={release.fixed} />
        </section>
      ))}
    </div>
  );
}

export function WhatsNewSheet({
  releases,
  description,
  onClose,
}: {
  releases: Release[];
  description: string;
  onClose: () => void;
}) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="max-h-[90dvh] overflow-y-auto pb-0 data-[side=bottom]:pb-0">
        <SheetHeader className="p-0">
          <SheetTitle>What&rsquo;s new</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <ReleaseList releases={releases} />
        {/* Stuck to the bottom so a long release never hides the way out. */}
        <SheetFooter className="sticky bottom-0 -mx-6 bg-surface px-6 pt-3 pb-[max(24px,env(safe-area-inset-bottom))]">
          <Button onClick={onClose}>Got it</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
