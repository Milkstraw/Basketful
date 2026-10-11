// P0-05 placeholder pages: each tab renders its top bar and empty state.
// Real screens replace these in phases 1 through 4.
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdminSection } from '@/features/admin/AdminSection';
import { signOut } from '@/features/auth/AuthProvider';
import { CatalogSection } from '@/features/settings/CatalogSection';
import { DisplayNameSection } from '@/features/settings/DisplayNameSection';
import { NotificationsSection } from '@/features/notifications/NotificationsSection';
import { DefaultServingsSection } from '@/features/settings/DefaultServingsSection';
import { ExportSection } from '@/features/settings/ExportSection';
import { InstallSection } from '@/features/settings/InstallSection';
import { RecipesToCheckSection } from '@/features/settings/RecipesToCheckSection';
import { StoresSection } from '@/features/settings/StoresSection';
import { ThemeSection } from '@/features/settings/ThemeSection';
import { UnitsSection } from '@/features/settings/UnitsSection';
import { WeekStartSection } from '@/features/settings/WeekStartSection';
import { WhatsNewSection } from '@/features/releases/WhatsNewSection';
import { TopBar } from './AppShell';

function SignOutSection() {
  return (
    <section className="flex flex-col gap-3 rounded-card bg-surface p-5">
      <Button variant="destructive" onClick={() => void signOut()} className="self-start">
        <LogOut /> Sign out
      </Button>
    </section>
  );
}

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
      <div className="flex flex-col gap-5" data-motion-group>
        <DisplayNameSection />
        <NotificationsSection />
        <WeekStartSection />
        <UnitsSection />
        <DefaultServingsSection />
        <ThemeSection />
        <StoresSection />
        <CatalogSection />
        <RecipesToCheckSection />
        <ExportSection />
        <InstallSection />
        <WhatsNewSection />
        <AdminSection />
        <SignOutSection />
      </div>
    </>
  );
}
