// #143: when the loading screen comes down.
import { StrictMode } from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { holdSplash, resetSplash, splashReady } from './splash';
import { SplashHold } from './SplashHold';

const splash = () => document.getElementById('splash');
const tick = () => Promise.resolve();

beforeEach(() => {
  resetSplash();
  vi.useFakeTimers();
  const el = document.createElement('div');
  el.id = 'splash';
  document.body.append(el);
});

afterEach(() => {
  splash()?.remove();
  vi.useRealTimers();
});

test('with nothing holding it, the first commit takes the splash down', async () => {
  splashReady();
  await tick();
  // Fading: marked so the CSS runs the exit and it stops taking taps.
  expect(splash()?.hasAttribute('data-leaving')).toBe(true);
  splash()!.dispatchEvent(new Event('animationend'));
  expect(splash()).toBeNull();
});

test('a browser that never reports the animation ending still loses the splash', async () => {
  splashReady();
  await tick();
  vi.advanceTimersByTime(400);
  expect(splash()).toBeNull();
});

test('a hold keeps it up past the first commit, and releasing it takes it down', async () => {
  const release = holdSplash();
  splashReady();
  await tick();
  expect(splash()?.hasAttribute('data-leaving')).toBe(false);

  release();
  // Releasing twice is one release.
  release();
  await tick();
  expect(splash()?.hasAttribute('data-leaving')).toBe(true);
});

test('nothing dismisses it before the app has rendered', async () => {
  const release = holdSplash();
  release();
  await tick();
  expect(splash()?.hasAttribute('data-leaving')).toBe(false);
});

test('two holds wait for both', async () => {
  const first = holdSplash();
  const second = holdSplash();
  splashReady();
  first();
  await tick();
  expect(splash()?.hasAttribute('data-leaving')).toBe(false);
  second();
  await tick();
  expect(splash()?.hasAttribute('data-leaving')).toBe(true);
});

test('once down it stays down', async () => {
  splashReady();
  await tick();
  vi.advanceTimersByTime(400);
  const again = document.createElement('div');
  again.id = 'splash';
  document.body.append(again);
  const release = holdSplash();
  release();
  await tick();
  expect(again.hasAttribute('data-leaving')).toBe(false);
});

test('SplashHold holds while mounted, through StrictMode remounting its effects', async () => {
  const view = render(
    <StrictMode>
      <SplashHold />
    </StrictMode>,
  );
  splashReady();
  await tick();
  expect(splash()?.hasAttribute('data-leaving')).toBe(false);

  view.unmount();
  await tick();
  expect(splash()?.hasAttribute('data-leaving')).toBe(true);
});

test('with no splash on the page every call is a no-op', async () => {
  splash()!.remove();
  const release = holdSplash();
  splashReady();
  release();
  await tick();
  expect(splash()).toBeNull();
});
