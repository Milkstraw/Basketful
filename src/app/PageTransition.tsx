// P4-03, docs/design/motion.md. Two pieces:
//
// `PageTransitions` wraps the route table and holds the outgoing location
// while its screen leaves, so the two screens never overlap. `TransitionStage`
// sits inside the shell around the outlet, marks the items that move, and
// carries the phase and direction the CSS in index.css reads.
//
// The router's own location updates immediately, so the nav pill — which is
// outside the stage — marks the new tab the moment a thumb lands on it.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  Routes,
  UNSAFE_NavigationContext,
  useLocation,
  useNavigationType,
  type Location,
} from 'react-router';
import {
  exitDuration,
  isShellRoute,
  itemDelay,
  motionEnabled,
  transitionDirection,
  type Direction,
  type Phase,
} from './motion';

/** The screen being held on its way out. Null whenever nothing is leaving. */
type Outgoing = { location: Location; direction: Direction };

type Transition = {
  /**
   * Where the router actually is, which is ahead of what is on screen while a
   * screen leaves. `<Routes location>` overrides useLocation for everything
   * below it, so the nav pill has to read this to light the new tab on the tap
   * rather than a third of a second later.
   */
  current: string;
  phase: Phase;
  direction: Direction;
  /**
   * Changes whenever the items have to be re-marked: a new screen, or a new
   * phase. Keyed on the path, never on `location.key` — the router mints a new
   * key for a history entry that only rewrites the query string, and keying on
   * that replays the whole entrance on every filter chip and store tab.
   */
  stageKey: string;
  /** The stage tells the wrapper how many items it holds, so it waits for all of them. */
  report: (itemCount: number) => void;
};

// Null lets a page render outside the wrapper — tests, the dev token page —
// with no transition at all.
const TransitionContext = createContext<Transition | null>(null);

export function PageTransitions({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const previous = useRef(location);
  const itemCount = useRef(0);
  /** When the screen now leaving is due to be committed. 0 when nothing is. */
  const deadline = useRef(0);
  /**
   * The location `outgoing` holds, kept where the navigation effect can read
   * it without re-running on every hold. Only `commit` and the hold below
   * write it, together with the state, so the two cannot drift.
   */
  const held = useRef<Location | null>(null);
  const report = useCallback((count: number) => {
    itemCount.current = count;
  }, []);

  useEffect(() => {
    const from = previous.current;
    previous.current = location;
    const now = Date.now();
    const commit = () => {
      deadline.current = 0;
      held.current = null;
      setOutgoing(null);
    };
    // A redirect (/plan -> /plan/:week, /shop -> /plan/:week/shop) or a query
    // string the page writes for itself (the store tab) is the app's move, not
    // the reader's: it starts no exit of its own. It must not cancel the one
    // already running either. The tab tap that led here is still leaving, and
    // cutting it short is what left every hop into Plan and Shop with no swipe
    // once the redirect's query was warm enough to answer in the same tick.
    //
    // Unless it lands on the screen being held. The pill links to /plan and
    // /shop, never to the path on screen, so a second tap on Plan is a push to
    // a new path that starts an exit, and the redirect brings it straight back
    // to where it started. That is the same-tab tap below in two steps.
    if (navigationType === 'REPLACE') {
      const remaining = deadline.current - now;
      if (remaining <= 0 || held.current?.pathname === location.pathname) {
        commit();
        return;
      }
      const timer = setTimeout(commit, remaining);
      return () => clearTimeout(timer);
    }
    // A second tap on the same tab, and cook mode, which is outside the shell:
    // both land without an exit. This effect's cleanup has already cancelled
    // any exit in flight, so that one commits now rather than holding the old
    // screen forever.
    if (
      from.pathname === location.pathname ||
      !isShellRoute(from.pathname) ||
      !isShellRoute(location.pathname) ||
      !motionEnabled()
    ) {
      commit();
      return;
    }
    // Tapping a third tab mid-exit keeps the screen already leaving and only
    // re-aims it, so a screen the reader never saw is never put on stage.
    const leaving = held.current ?? from;
    held.current = leaving;
    setOutgoing({
      location: leaving,
      direction: transitionDirection(leaving.pathname, location.pathname),
    });
    // The screen already leaving keeps its original deadline. This effect
    // re-runs on every navigation and its cleanup kills the pending timer, so
    // starting a fresh full-length hold here meant a second tap pushed the
    // commit out by another exit: the outgoing items had finished departing,
    // the incoming screen was not mounted, and fast tab presses left the stage
    // blank with the entrance spent by the time it arrived.
    deadline.current = Math.max(now, deadline.current || 0);
    if (deadline.current <= now) deadline.current = now + exitDuration(itemCount.current);
    const timer = setTimeout(commit, deadline.current - now);
    return () => clearTimeout(timer);
  }, [location, navigationType]);

  const displayed = outgoing?.location ?? location;
  const phase: Phase = outgoing ? 'out' : 'in';

  // A new screen starts at the top, not at the old one's scroll offset. Only
  // on a new path, so a filter chip does not jump the list.
  const shownPath = useRef(displayed.pathname);
  useLayoutEffect(() => {
    if (shownPath.current === displayed.pathname) return;
    shownPath.current = displayed.pathname;
    window.scrollTo(0, 0);
  }, [displayed.pathname]);

  return (
    <TransitionContext.Provider
      value={{
        current: location.pathname,
        phase,
        direction: outgoing?.direction ?? -1,
        stageKey: `${displayed.pathname}:${phase}`,
        report,
      }}
    >
      <Routes location={displayed}>{children}</Routes>
    </TransitionContext.Provider>
  );
}

/** The path the router is on, even while an older screen is still on stage. */
export function useCurrentPathname(): string {
  const transition = useContext(TransitionContext);
  const displayed = useLocation().pathname;
  return transition?.current ?? displayed;
}

/**
 * Asks, at the moment it is called, whether the calling screen is still where
 * the history is. For a screen that rewrites its own URL from an effect.
 *
 * Neither `useLocation` nor `useCurrentPathname` can answer that. A screen on
 * its way out still renders under its own location, and the router pushes a
 * tap's history entry at once but renders it in a transition, so for a moment
 * after the tap even the context still names the old screen. A replace made
 * then resolves against the old path and overwrites the entry just pushed.
 * The navigator is the history object for BrowserRouter and MemoryRouter
 * alike; its `location` is the real one. If it has none, the context answers.
 */
export function useIsLiveScreen(): () => boolean {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const pathname = useLocation().pathname;
  const current = useCurrentPathname();
  return useCallback(() => {
    const real = (navigator as { location?: { pathname: string } }).location?.pathname;
    return (real ?? current) === pathname;
  }, [navigator, pathname, current]);
}

/**
 * Everything the stage holds moves as a separate object, in reading order. A
 * child marked `data-motion-group` stays put and hands its own children over
 * instead, at any depth, so a grid of six recipe cards reads as six things
 * rising rather than one block.
 */
function motionItems(node: Element): HTMLElement[] {
  return [...node.children].flatMap((child) => {
    if (child.hasAttribute('data-motion-group')) return motionItems(child);
    return child instanceof HTMLElement ? [child] : [];
  });
}

/** A screen's loading placeholder: `Skeleton` from components/ui carries the slot. */
const SKELETON = '[data-slot="skeleton"]';

export function TransitionStage({ children }: { children: ReactNode }) {
  const transition = useContext(TransitionContext);
  const phase = transition?.phase ?? 'in';
  const stageKey = transition?.stageKey ?? 'static';
  const report = transition?.report;
  const ref = useRef<HTMLDivElement>(null);
  const mark = useRef(() => {});
  /** The two frames an entrance is held for (#142). 0 when none is pending. */
  const release = useRef(0);

  // Delays count through the items that are not marked yet, so a screen mounting
  // whole staggers from the top, and a batch of recipes landing from the network
  // later staggers among itself instead of inheriting the delay of wherever it
  // sits on the page. Items already marked are left alone, so a settled
  // animation is never restarted.
  //
  // The phase is written here rather than in the JSX so that a screen told to
  // leave can be read first (#142): once `data-page-phase` says `out` the
  // browser has already swapped the rise for the departure, and an item caught
  // mid-rise would have jumped to its resting spot.
  useLayoutEffect(() => {
    mark.current = () => {
      const root = ref.current;
      if (!root) return;
      if (root.dataset.motionKey !== stageKey) {
        // A redirect off a placeholder (/shop -> /plan/:week/shop) is the same
        // entrance still arriving, not a second one.
        const sameEntrance =
          phase === 'in' && root.dataset.pagePhase === 'in' && 'motionSkeleton' in root.dataset;
        root.dataset.motionKey = stageKey;
        if (!sameEntrance) {
          const marked = [...root.querySelectorAll<HTMLElement>('[data-motion-item]')];
          // Where each item is right now, read before anything changes.
          const from =
            phase === 'out'
              ? marked.map((el) => {
                  const { opacity, transform } = getComputedStyle(el);
                  return { el, opacity, transform };
                })
              : [];
          for (const el of marked) {
            el.removeAttribute('data-motion-item');
            el.style.removeProperty('--motion-delay');
            el.style.removeProperty('--motion-from-opacity');
            el.style.removeProperty('--motion-from-transform');
          }
          for (const { el, opacity, transform } of from) {
            if (opacity) el.style.setProperty('--motion-from-opacity', opacity);
            if (transform) el.style.setProperty('--motion-from-transform', transform);
          }
          delete root.dataset.motionSkeleton;
          cancelAnimationFrame(release.current);
          release.current = 0;
          delete root.dataset.motionHold;
          // The whole screen renders in one long frame, and the rise's clock
          // would be running through it. Held at its first keyframe until that
          // frame has painted, the rise starts where the eye can see it.
          if (phase === 'in') {
            root.dataset.motionHold = '';
            release.current = requestAnimationFrame(() => {
              release.current = requestAnimationFrame(() => {
                release.current = 0;
                delete root.dataset.motionHold;
              });
            });
          }
        }
      }
      root.dataset.pagePhase = phase;
      // Content that takes a placeholder's place fades where it stands: the
      // screen has already risen once.
      const late = 'motionSkeleton' in root.dataset;
      const items = motionItems(root);
      let fresh = 0;
      for (const el of items) {
        if (el.hasAttribute('data-motion-item')) continue;
        const placeholder = el.matches(SKELETON) || !!el.querySelector(SKELETON);
        if (placeholder) root.dataset.motionSkeleton = '';
        if (late && phase === 'in') {
          el.setAttribute('data-motion-item', 'fade');
          continue;
        }
        el.style.setProperty('--motion-delay', `${itemDelay(fresh, phase)}ms`);
        el.setAttribute('data-motion-item', '');
        fresh += 1;
      }
      // The placeholder has been replaced: what happens on this screen from
      // here on, a redirect included, is no longer part of that entrance.
      if (late && !root.querySelector(SKELETON)) delete root.dataset.motionSkeleton;
      report?.(items.length);
    };
    mark.current();
  });

  // The stage is an ancestor of the screen, so a query resolving inside the
  // screen re-renders the page without re-rendering the stage. Watching the
  // subtree is what catches those rows; only child lists are observed, so
  // marking an item cannot set the observer off again.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const observer = new MutationObserver(() => mark.current());
    observer.observe(root, { childList: true, subtree: true });
    // The hold's frames are left running: StrictMode runs this cleanup between
    // two mounts in development, and a cancelled release kept the first screen
    // paused, invisible, at its first keyframe.
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} style={{ '--motion-dir': transition?.direction ?? -1 } as CSSProperties}>
      {children}
    </div>
  );
}
