// Spec 12 "Navigation": floating white pill 22 px above the safe area with
// four 56 px icon tabs, active tab a black 20 px-radius square. On desktop
// (md+) the pill becomes a left rail. Content sits in 24 px gutters on phones,
// 32 px on desktop, 720 px max.
import type { ReactNode } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, Settings, ShoppingBasket } from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/LogoMark';
import { OfflineBanner } from '@/components/OfflineBanner';

const tabs = [
  { to: '/recipes', label: 'Recipes', Icon: BookOpen },
  { to: '/plan', label: 'Plan', Icon: CalendarDays },
  { to: '/shop', label: 'Shop', Icon: ShoppingBasket },
  { to: '/settings', label: 'Settings', Icon: Settings },
];

// The shopping list lives at /plan/:week/shop, under Plan's path, so the tab
// is picked by path shape rather than NavLink's prefix match.
function currentTab(pathname: string): string | undefined {
  if (/^\/plan\/[^/]+\/shop(\/|$)/.test(pathname)) return '/shop';
  return tabs.find(({ to }) => pathname === to || pathname.startsWith(`${to}/`))?.to;
}

export function NavPill() {
  const current = currentTab(useLocation().pathname);
  return (
    <nav
      aria-label="Main"
      className="fixed bottom-[calc(22px+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 gap-1 rounded-[30px] bg-surface p-1.5 shadow-nav md:top-1/2 md:bottom-auto md:left-8 md:-translate-x-0 md:-translate-y-1/2 md:flex-col"
    >
      {tabs.map(({ to, label, Icon }) => (
        <Link
          key={to}
          to={to}
          aria-label={label}
          aria-current={current === to ? 'page' : undefined}
          className="flex size-14 items-center justify-center rounded-tab text-ink transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-ink aria-[current=page]:text-surface"
        >
          <Icon className="size-[22px]" />
        </Link>
      ))}
    </nav>
  );
}

export function TopBar({ back = false, actions }: { back?: boolean; actions?: ReactNode }) {
  const navigate = useNavigate();
  return (
    <header className="flex h-11 items-center justify-between">
      {back ? (
        <Button variant="surface" size="circle" aria-label="Back" onClick={() => navigate(-1)}>
          <ArrowLeft />
        </Button>
      ) : (
        <LogoMark />
      )}
      <div className="flex gap-2">{actions}</div>
    </header>
  );
}

export function AppShell() {
  return (
    <>
      <div className="md:pl-[104px]">
        <main className="mx-auto max-w-[720px] px-6 pt-4 pb-[calc(112px+env(safe-area-inset-bottom))] md:px-8 md:pb-8">
          <OfflineBanner />
          <Outlet />
        </main>
      </div>
      <NavPill />
    </>
  );
}
