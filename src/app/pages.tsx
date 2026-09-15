// P0-05 placeholder pages: each tab renders its top bar and empty state.
// Real screens replace these in phases 1 through 4.
import { ExportSection } from '@/features/settings/ExportSection';
import { InstallSection } from '@/features/settings/InstallSection';
import { UnitsSection } from '@/features/settings/UnitsSection';
import { TopBar } from './AppShell';

function Heading({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <div className="my-5">
      <p className="text-eyebrow text-muted">{eyebrow}</p>
      <h1 className="text-heading">{children}</h1>
    </div>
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
        <UnitsSection />
        <ExportSection />
        <InstallSection />
        <p className="text-body text-muted">Week start and stores land in phase 3.</p>
      </div>
    </>
  );
}
