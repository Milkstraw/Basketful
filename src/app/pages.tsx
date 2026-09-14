// P0-05 placeholder pages: each tab renders its top bar and empty state.
// Real screens replace these in phases 1 through 4.
import { CalendarDays, ShoppingBasket } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { ExportSection } from '@/features/settings/ExportSection';
import { Button } from '@/components/ui/button';
import { TopBar } from './AppShell';

function Heading({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <div className="my-5">
      <p className="text-eyebrow text-muted">{eyebrow}</p>
      <h1 className="text-heading">{children}</h1>
    </div>
  );
}

export function PlanPage() {
  return (
    <>
      <TopBar />
      <Heading eyebrow="This week">
        What's <b className="font-bold">cooking</b>
      </Heading>
      <EmptyState icon={<CalendarDays />} action={<Button>Plan the week</Button>}>
        Nothing planned yet. Pick a day and add a recipe.
      </EmptyState>
    </>
  );
}

export function ShopPage() {
  return (
    <>
      <TopBar />
      <Heading eyebrow="Shopping">
        Your <b className="font-bold">list</b>
      </Heading>
      <EmptyState icon={<ShoppingBasket />}>
        Nothing to buy yet. Add recipes to the plan and the list fills itself.
      </EmptyState>
    </>
  );
}

export function SettingsPage() {
  return (
    <>
      <TopBar />
      <Heading eyebrow="Household">
        <b className="font-bold">Settings</b>
      </Heading>
      <div className="flex flex-col gap-5">
        <ExportSection />
        <p className="text-body text-muted">Week start, units, and stores land in phase 3.</p>
      </div>
    </>
  );
}
