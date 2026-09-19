import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, useNavigate, useSearchParams } from 'react-router';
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
