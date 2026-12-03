// Spec 12 "Navigation": floating white pill 22 px above the safe area with
// four 56 px icon tabs, active tab a black 20 px-radius square. On desktop
// (md+) the pill becomes a left rail. Content sits in 24 px gutters on phones,
// 32 px on desktop, 720 px max.
import type { ReactNode } from 'react';
import { ArrowLeft, BookOpen, CalendarDays, Settings, ShoppingBasket } from 'lucide-react';
import { Link, Outlet, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { BasketMark } from '@/components/LogoMark';
import { OfflineBanner } from '@/components/OfflineBanner';
import { UpdateBanner } from '@/features/releases/UpdateBanner';
import { WhatsNewGate } from '@/features/releases/WhatsNewGate';
import { useHousehold } from '@/features/auth/AuthProvider';
import { usePushSync } from '@/features/notifications/pushApi';
import { activeWeekStart } from '@/features/plans/weeks';
import { usePlanDefaults } from '@/features/recipes/detailApi';
import { SchemaBanner } from './SchemaBanner';
import { TransitionStage, useCurrentPathname } from './PageTransition';
import { TAB_PATHS, tabPath, type TabPath } from './motion';

// The order lives in motion.ts, which reads it to work out which way a screen
// leaves; this is the same list with something to draw. Typing it against
// TAB_PATHS means the two cannot drift.
const TAB_META: Record<TabPath, { label: string; Icon: typeof BookOpen }> = {
  '/recipes': { label: 'Recipes', Icon: BookOpen },
  '/plan': { label: 'Plan', Icon: CalendarDays },
  '/shop': { label: 'Shop', Icon: ShoppingBasket },
  '/settings': { label: 'Settings', Icon: Settings },
};
const tabs = TAB_PATHS.map((to) => ({ to, ...TAB_META[to] }));

/**
 * Where each tab goes. Plan and Shop go straight to this week once the
 * household's week start is cached, the same answer `/plan` and `/shop` would
 * redirect to. Without that a second tap on the live tab is a push to a new
 * path: the screen starts leaving before the redirect brings it straight back,
 * and it slides off and rises again as itself (#88). With it, a re-tap is a
 * same-path tap and nothing moves. The bare paths stay for a cold cache.
 */
function useTabTargets(): (at: Date) => Record<TabPath, string> {
  const household = useHousehold();
  const defaults = usePlanDefaults(household.data?.household_id);
  const weekStartDow = defaults.data?.weekStartDow;
  return (at) => {
    const week = weekStartDow === undefined ? null : activeWeekStart(at, weekStartDow);
    return {
      '/recipes': '/recipes',
      '/plan': week ? `/plan/${week}` : '/plan',
      '/shop': week ? `/plan/${week}/shop` : '/shop',
      '/settings': '/settings',
    };
  };
}

export function NavPill() {
  const current = tabPath(useCurrentPathname());
  const targetsAt = useTabTargets();
  const targets = targetsAt(new Date());
  const navigate = useNavigate();
  return (
    <nav
      data-nav-pill
      aria-label="Main"
      className="fixed bottom-[calc(22px+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 gap-1 rounded-[30px] bg-surface p-1.5 shadow-nav md:top-1/2 md:bottom-auto md:left-8 md:-translate-x-0 md:-translate-y-1/2 md:flex-col"
    >
      {tabs.map(({ to, label, Icon }) => (
        <Link
          key={to}
          to={targets[to]}
          aria-label={label}
          aria-current={current === to ? 'page' : undefined}
          // The week is worked out when the pill renders. An app left open
          // over a week boundary has not re-rendered it, so check again at
          // the tap, as the /plan redirect did, and go to this week instead.
          onClick={(e) => {
            const now = targetsAt(new Date())[to];
            if (now === targets[to]) return;
            e.preventDefault();
            void navigate(now);
          }}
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
        <BasketMark />
      )}
      <div className="flex gap-2">{actions}</div>
    </header>
  );
}

export function AppShell() {
  usePushSync();
  return (
    <>
      <div className="md:pl-[104px]">
        <main className="mx-auto max-w-[720px] px-6 pt-4 pb-[calc(112px+env(safe-area-inset-bottom))] md:px-8 md:pb-8">
          <OfflineBanner />
          <UpdateBanner />
          <SchemaBanner />
          <TransitionStage>
            <Outlet />
          </TransitionStage>
        </main>
      </div>
      <NavPill />
      <WhatsNewGate />
    </>
  );
}
