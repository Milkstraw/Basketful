import { StrictMode, useEffect } from 'react';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Navigate, Route, useNavigate, useSearchParams } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import { ENTER, EXIT, exitDuration } from './motion';
import { PageTransitions, TransitionStage } from './PageTransition';

function Screen({ name, group = false }: { name: string; group?: boolean }) {
  const navigate = useNavigate();
  return (
    <TransitionStage>
      <h1>{name}</h1>
      <div data-testid="group" {...(group ? { 'data-motion-group': '' } : {})}>
        <p>one</p>
        <p>two</p>
      </div>
      <button type="button" onClick={() => navigate('/plan')}>
        To plan
      </button>
      <button type="button" onClick={() => navigate('/recipes')}>
        To recipes
      </button>
    </TransitionStage>
  );
}

function app(entry: string, group = false) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <PageTransitions>
        <Route path="/recipes" element={<Screen name="Recipes" group={group} />} />
        <Route path="/plan" element={<Screen name="Plan" group={group} />} />
      </PageTransitions>
    </MemoryRouter>,
  );
}

const stage = () => document.querySelector('[data-page-phase]') as HTMLElement;
const items = () => [...document.querySelectorAll<HTMLElement>('[data-motion-item]')];
const delays = () => items().map((el) => el.style.getPropertyValue('--motion-delay'));

test('every child of the stage is marked, in reading order', () => {
  app('/recipes');
  expect(items().map((el) => el.tagName)).toEqual(['H1', 'DIV', 'BUTTON', 'BUTTON']);
  expect(delays()).toEqual(['0ms', '40ms', '80ms', '120ms']);
});

test('a group stays put and hands its children over instead', () => {
  app('/recipes', true);
  // The group itself does not move; its two paragraphs do, in its place.
  expect(screen.getByTestId('group').hasAttribute('data-motion-item')).toBe(false);
  expect(items().map((el) => el.tagName)).toEqual(['H1', 'P', 'P', 'BUTTON', 'BUTTON']);
  expect(delays()).toEqual(['0ms', '40ms', '80ms', '120ms', '160ms']);
});

test('without motion the route commits in the same tick', async () => {
  app('/recipes');
  await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
  expect(screen.getByRole('heading').textContent).toBe('Plan');
  expect(stage().dataset.pagePhase).toBe('in');
});

// Everything below runs with motion on. jsdom has neither matchMedia nor the
// Web Animations API — which is what keeps motion off in the rest of the suite
// — so the test supplies both.
function enableMotion() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false }),
  });
  Object.defineProperty(window.Element.prototype, 'animate', {
    configurable: true,
    value: () => ({}),
  });
  vi.useFakeTimers();
  return () => {
    delete (window as { matchMedia?: unknown }).matchMedia;
    delete (window.Element.prototype as { animate?: unknown }).animate;
    vi.useRealTimers();
  };
}

test('with motion on, the old screen is held until it has left', async () => {
  const restore = enableMotion();
  try {
    app('/recipes');
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());

    // Still the old screen, now on its way out and to the left.
    expect(screen.getByRole('heading').textContent).toBe('Recipes');
    expect(stage().dataset.pagePhase).toBe('out');
    expect(stage().style.getPropertyValue('--motion-dir')).toBe('-1');
    expect(delays()).toEqual([0, 1, 2, 3].map((i) => `${i * EXIT.stagger}ms`));

    await act(async () => void vi.advanceTimersByTime(exitDuration(4)));
    expect(screen.getByRole('heading').textContent).toBe('Plan');
    expect(stage().dataset.pagePhase).toBe('in');
    expect(delays()).toEqual([0, 1, 2, 3].map((i) => `${i * ENTER.stagger}ms`));
  } finally {
    restore();
  }
});

test('going back sends the old screen the other way', async () => {
  const restore = enableMotion();
  try {
    app('/plan');
    await act(async () => screen.getByRole('button', { name: 'To recipes' }).click());
    expect(stage().style.getPropertyValue('--motion-dir')).toBe('1');
  } finally {
    restore();
  }
});

test('navigating to the same path mid-exit commits instead of holding the old screen', async () => {
  const restore = enableMotion();
  try {
    app('/recipes');
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
    expect(stage().dataset.pagePhase).toBe('out');

    // A second tap on the same tab: no new exit, and the first one must not be stranded.
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
    expect(screen.getByRole('heading').textContent).toBe('Plan');
    expect(stage().dataset.pagePhase).toBe('in');
  } finally {
    restore();
  }
});

test('a new screen starts scrolled to the top', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    app('/recipes');
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  } finally {
    scrollTo.mockRestore();
  }
});

test('a query-string change does not replay the entrance', async () => {
  function Filters() {
    const [params, setParams] = useSearchParams();
    return (
      <TransitionStage>
        <h1>Recipes</h1>
        <button type="button" onClick={() => setParams({ sort: 'title' })}>
          Sort
        </button>
        <p>{params.get('sort') ?? 'none'}</p>
      </TransitionStage>
    );
  }
  render(
    <MemoryRouter initialEntries={['/recipes']}>
      <PageTransitions>
        <Route path="/recipes" element={<Filters />} />
      </PageTransitions>
    </MemoryRouter>,
  );
  // The stage re-marks its items, restarting their animation, whenever this key
  // changes. The router mints a fresh location.key for a query-only entry, so
  // keying on that would replay the entrance on every filter chip.
  const before = stage().dataset.motionKey;
  expect(delays()).toEqual(['0ms', '40ms', '80ms']);

  await act(async () => screen.getByRole('button', { name: 'Sort' }).click());

  expect(screen.getByText('title')).toBeTruthy();
  expect(stage().dataset.motionKey).toBe(before);
  expect(delays()).toEqual(['0ms', '40ms', '80ms']);
});

beforeEach(() => {
  document.body.innerHTML = '';
});

// A second navigation while a screen is still leaving used to restart the hold
// from zero, so tapping quickly through the tabs left the stage blank: the old
// items had finished departing and the new screen was not mounted yet.
test('a second navigation mid-exit keeps the first deadline', async () => {
  const restore = enableMotion();
  try {
    app('/recipes');
    const hold = exitDuration(4);
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());

    await act(async () => void vi.advanceTimersByTime(hold - 20));
    expect(stage().dataset.pagePhase).toBe('out');
    // Changing course this late must not buy the outgoing screen more time.
    await act(async () => screen.getByRole('button', { name: 'To recipes' }).click());
    expect(stage().dataset.pagePhase).toBe('out');

    await act(async () => void vi.advanceTimersByTime(20));
    expect(stage().dataset.pagePhase).toBe('in');
    expect(screen.getByRole('heading').textContent).toBe('Recipes');
  } finally {
    restore();
  }
});

// docs/specs/FIX-redirect-cancels-page-transition.md. Two of the four tabs are
// redirect-only routes: /plan and /shop read the active week from a query and
// replace themselves with /plan/:weekStart. With that query warm the redirect
// fires in the incoming route's first render — before the exit is even set up
// — and a REPLACE used to cancel the screen already leaving, so every hop onto
// Plan or Shop lost its swipe the moment the week was cached.
function Redirect({ to }: { to: string }) {
  return <Navigate to={to} replace />;
}

/** Four items, like `Screen`, so the holds below are `exitDuration(4)` too. */
function TabScreen({ name }: { name: string }) {
  const navigate = useNavigate();
  return (
    <TransitionStage>
      <h1>{name}</h1>
      <button type="button" onClick={() => navigate('/plan')}>
        To plan
      </button>
      <button type="button" onClick={() => navigate('/shop')}>
        To shop
      </button>
      <button type="button" onClick={() => navigate('/recipes')}>
        To recipes
      </button>
    </TransitionStage>
  );
}

/** ShoppingPage writes the selected store into the query string on arrival. */
function StoreTab() {
  const [params, setParams] = useSearchParams();
  const store = params.get('store');
  useEffect(() => {
    if (!store) setParams({ store: 'aldi' }, { replace: true });
  }, [store, setParams]);
  return <TabScreen name="Shop" />;
}

function redirectingApp(entry = '/recipes') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <PageTransitions>
        <Route path="/recipes" element={<TabScreen name="Recipes" />} />
        <Route path="/plan" element={<Redirect to="/plan/2026-09-21" />} />
        <Route path="/plan/:weekStart" element={<TabScreen name="Plan" />} />
        <Route path="/shop" element={<Redirect to="/plan/2026-09-21/shop" />} />
        <Route path="/plan/:weekStart/shop" element={<StoreTab />} />
      </PageTransitions>
    </MemoryRouter>,
  );
}

test('a tab that redirects still holds the old screen while it leaves', async () => {
  const restore = enableMotion();
  try {
    redirectingApp();
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());

    // The redirect lands under the outgoing screen rather than replacing it.
    expect(screen.getByRole('heading').textContent).toBe('Recipes');
    expect(stage().dataset.pagePhase).toBe('out');
    expect(stage().style.getPropertyValue('--motion-dir')).toBe('-1');

    // ...and the route commits to where the redirect went, not to the redirect.
    await act(async () => void vi.advanceTimersByTime(exitDuration(4)));
    expect(screen.getByRole('heading').textContent).toBe('Plan');
    expect(stage().dataset.pagePhase).toBe('in');
  } finally {
    restore();
  }
});

test('a page writing its own query string does not cut the exit short', async () => {
  const restore = enableMotion();
  try {
    redirectingApp();
    await act(async () => screen.getByRole('button', { name: 'To shop' }).click());
    expect(screen.getByRole('heading').textContent).toBe('Recipes');
    expect(stage().dataset.pagePhase).toBe('out');

    await act(async () => void vi.advanceTimersByTime(exitDuration(4)));
    expect(screen.getByRole('heading').textContent).toBe('Shop');
    expect(stage().dataset.pagePhase).toBe('in');
  } finally {
    restore();
  }
});

/**
 * The cold-cache redirect: a skeleton while the week loads, then the replace.
 * It is not mounted while the old screen is held, so its timer only runs once
 * the hold has committed and the replace always lands after it.
 */
function SlowRedirect({ to }: { to: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    const timer = setTimeout(() => void navigate(to, { replace: true }), 1000);
    return () => clearTimeout(timer);
  }, [to, navigate]);
  return (
    <TransitionStage>
      <h1>Loading</h1>
    </TransitionStage>
  );
}

test('a redirect landing after the hold has expired holds nothing', async () => {
  const restore = enableMotion();
  try {
    render(
      <MemoryRouter initialEntries={['/recipes']}>
        <PageTransitions>
          <Route path="/recipes" element={<TabScreen name="Recipes" />} />
          <Route path="/plan" element={<SlowRedirect to="/plan/2026-09-21" />} />
          <Route path="/plan/:weekStart" element={<TabScreen name="Plan" />} />
        </PageTransitions>
      </MemoryRouter>,
    );
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
    expect(stage().dataset.pagePhase).toBe('out');
    await act(async () => void vi.advanceTimersByTime(exitDuration(4)));
    expect(screen.getByRole('heading').textContent).toBe('Loading');
    expect(stage().dataset.pagePhase).toBe('in');

    // The replace lands with no time left on the hold: the skeleton is not
    // held on its way out, the destination simply enters.
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole('heading').textContent).toBe('Plan');
    expect(stage().dataset.pagePhase).toBe('in');
  } finally {
    restore();
  }
});

// The pill links to /plan and /shop, never to the path on screen, so a second
// tap on the live Plan or Shop tab is a push to a new path. The redirect then
// replaces straight back to the screen that would be leaving, and that has to
// commit like any other same-tab tap rather than sweep the screen off and
// bring it back as itself.
test('a second tap on the Plan tab, already on Plan, does not swipe', async () => {
  const restore = enableMotion();
  try {
    redirectingApp('/plan/2026-09-21');
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
    expect(stage().dataset.pagePhase).toBe('in');
    expect(screen.getByRole('heading').textContent).toBe('Plan');

    await act(async () => void vi.advanceTimersByTime(exitDuration(4)));
    expect(stage().dataset.pagePhase).toBe('in');
    expect(screen.getByRole('heading').textContent).toBe('Plan');
  } finally {
    restore();
  }
});

test('a second tap on the Shop tab, already on Shop, does not swipe', async () => {
  const restore = enableMotion();
  try {
    redirectingApp('/plan/2026-09-21/shop');
    await act(async () => screen.getByRole('button', { name: 'To shop' }).click());
    expect(stage().dataset.pagePhase).toBe('in');
    expect(screen.getByRole('heading').textContent).toBe('Shop');

    await act(async () => void vi.advanceTimersByTime(exitDuration(4)));
    expect(stage().dataset.pagePhase).toBe('in');
    expect(screen.getByRole('heading').textContent).toBe('Shop');
  } finally {
    restore();
  }
});

test('leaving a page the redirect landed on still swipes', async () => {
  const restore = enableMotion();
  try {
    redirectingApp();
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
    await act(async () => void vi.advanceTimersByTime(exitDuration(4)));

    await act(async () => screen.getByRole('button', { name: 'To recipes' }).click());
    expect(stage().dataset.pagePhase).toBe('out');
    expect(stage().style.getPropertyValue('--motion-dir')).toBe('1');
  } finally {
    restore();
  }
});

test('a later navigation still gets a hold of its own', async () => {
  const restore = enableMotion();
  try {
    app('/recipes');
    const hold = exitDuration(4);
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());
    await act(async () => void vi.advanceTimersByTime(hold));
    expect(stage().dataset.pagePhase).toBe('in');

    await act(async () => screen.getByRole('button', { name: 'To recipes' }).click());
    await act(async () => void vi.advanceTimersByTime(hold - 1));
    expect(stage().dataset.pagePhase).toBe('out');
    await act(async () => void vi.advanceTimersByTime(1));
    expect(stage().dataset.pagePhase).toBe('in');
  } finally {
    restore();
  }
});

// #142. The three glitches: the entrance starting before the first paint, a
// screen rising a second time when its placeholder is replaced, and an item
// caught mid-rise snapping to rest before it leaves.

/** Collects animation frames so a test can paint them one at a time. */
function manualFrames() {
  const queue: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue[id - 1] = () => {};
  });
  return {
    paint: () => act(() => queue.splice(0).forEach((cb) => cb(0))),
    restore: () => vi.unstubAllGlobals(),
  };
}

test('the entrance is held at its start until after the first paint', () => {
  const frames = manualFrames();
  try {
    app('/recipes');
    // Marked and held: paused on the first keyframe, so nothing has moved yet.
    expect(items()).toHaveLength(4);
    expect(stage().hasAttribute('data-motion-hold')).toBe(true);
    // The frame the screen first paints in.
    frames.paint();
    expect(stage().hasAttribute('data-motion-hold')).toBe(true);
    // The one after it: only now does the rise run.
    frames.paint();
    expect(stage().hasAttribute('data-motion-hold')).toBe(false);
  } finally {
    frames.restore();
  }
});

test('the hold also lifts under StrictMode, which remounts effects in development', () => {
  const frames = manualFrames();
  try {
    render(
      <StrictMode>
        <Loading ready />
      </StrictMode>,
    );
    expect(stage().hasAttribute('data-motion-hold')).toBe(true);
    frames.paint();
    frames.paint();
    expect(stage().hasAttribute('data-motion-hold')).toBe(false);
  } finally {
    frames.restore();
  }
});

function Loading({ ready }: { ready: boolean }) {
  return (
    <TransitionStage>
      <h1>Shop</h1>
      {ready ? (
        <>
          <p>Produce</p>
          <p>Dairy</p>
        </>
      ) : (
        <div data-slot="skeleton" />
      )}
    </TransitionStage>
  );
}

test('content replacing a placeholder fades in place and does not rise again', async () => {
  const frames = manualFrames();
  try {
    const view = render(<Loading ready={false} />);
    expect(items().map((el) => el.getAttribute('data-motion-item'))).toEqual(['', '']);
    frames.paint();
    frames.paint();

    view.rerender(<Loading ready />);
    // MutationObserver callbacks are microtasks.
    await act(async () => {});
    // The heading keeps its finished rise; the rows are marked to fade, with
    // no stagger and no second hold.
    expect(items().map((el) => [el.tagName, el.getAttribute('data-motion-item')])).toEqual([
      ['H1', ''],
      ['P', 'fade'],
      ['P', 'fade'],
    ]);
    expect(delays()).toEqual(['0ms', '', '']);
    expect(stage().hasAttribute('data-motion-hold')).toBe(false);
  } finally {
    frames.restore();
  }
});

test('content arriving late on a screen with no placeholder still rises', async () => {
  function Late({ ready }: { ready: boolean }) {
    return (
      <TransitionStage>
        <h1>Recipes</h1>
        {ready && <p>Soup</p>}
      </TransitionStage>
    );
  }
  const view = render(<Late ready={false} />);
  view.rerender(<Late ready />);
  await act(async () => {});
  expect(items().map((el) => el.getAttribute('data-motion-item'))).toEqual(['', '']);
});

test('an item caught mid-rise leaves from where it is', async () => {
  const restore = enableMotion();
  try {
    app('/recipes');
    // Halfway up: what the browser would report for an item mid-rise.
    const heading = screen.getByRole('heading');
    heading.style.opacity = '0.4';
    await act(async () => screen.getByRole('button', { name: 'To plan' }).click());

    expect(stage().dataset.pagePhase).toBe('out');
    expect(heading.style.getPropertyValue('--motion-from-opacity')).toBe('0.4');
    // An item at rest records being at rest.
    const button = screen.getByRole('button', { name: 'To plan' });
    expect(button.style.getPropertyValue('--motion-from-opacity')).toBe('1');
    // And the exit keeps its own stagger.
    expect(delays()).toEqual([
      '0ms',
      `${EXIT.stagger}ms`,
      `${EXIT.stagger * 2}ms`,
      `${EXIT.stagger * 3}ms`,
    ]);
  } finally {
    restore();
  }
});

test('once the placeholder is gone, the next screen is an entrance of its own', async () => {
  const frames = manualFrames();
  try {
    // One stage across both screens, as AppShell has it.
    function Shell({ path, ready }: { path: string; ready: boolean }) {
      return (
        <MemoryRouter initialEntries={['/edit']}>
          <PageTransitions>
            <Route
              path="*"
              element={
                <TransitionStage>
                  {path === '/edit' ? (
                    ready ? (
                      <p>form</p>
                    ) : (
                      <div data-slot="skeleton" />
                    )
                  ) : (
                    <h1>Recipe</h1>
                  )}
                </TransitionStage>
              }
            />
          </PageTransitions>
        </MemoryRouter>
      );
    }
    const view = render(<Shell path="/edit" ready={false} />);
    expect('motionSkeleton' in stage().dataset).toBe(true);
    view.rerender(<Shell path="/edit" ready />);
    await act(async () => {});
    // The form faded in over the placeholder, and that entrance is over.
    expect(items().map((el) => el.getAttribute('data-motion-item'))).toEqual(['fade']);
    expect('motionSkeleton' in stage().dataset).toBe(false);

    // Whatever the screen shows next is not "late" any more: it rises.
    view.rerender(<Shell path="/recipe" ready />);
    await act(async () => {});
    expect(items().map((el) => [el.tagName, el.getAttribute('data-motion-item')])).toEqual([
      ['H1', ''],
    ]);
  } finally {
    frames.restore();
  }
});
