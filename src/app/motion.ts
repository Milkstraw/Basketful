// P4-02, docs/design/motion.md: the pure half of the page transition. A screen
// assembles itself from the bottom, one item a beat behind the last; leaving,
// the same items sweep off the frame in the direction of travel.
//
// The numbers below are the authority. src/index.css repeats the two durations
// for the keyframes and says so — change them in both places or not at all.

/** The nav pill's order (AppShell renders it); it decides which way a screen leaves. */
export const TAB_PATHS = ['/recipes', '/plan', '/shop', '/settings'] as const;

export type TabPath = (typeof TAB_PATHS)[number];

export const ENTER = { duration: 400, stagger: 40, cap: 8 } as const;
export const EXIT = { duration: 200, stagger: 20, cap: 5 } as const;

/** -1: the outgoing screen leaves to the left. 1: it leaves to the right. */
export type Direction = -1 | 1;

export type Phase = 'in' | 'out';

/**
 * Which tab owns a path. The shopping list lives at /plan/:week/shop, under
 * Plan's path, so the tab is picked by path shape rather than by prefix.
 */
export function tabPath(pathname: string): TabPath | undefined {
  if (/^\/plan\/[^/]+\/shop(\/|$)/.test(pathname)) return '/shop';
  return TAB_PATHS.find((to) => pathname === to || pathname.startsWith(`${to}/`));
}

function depth(pathname: string): number {
  return pathname.split('/').filter(Boolean).length;
}

/**
 * The sign of the X translation the outgoing screen takes. Moving right along
 * the nav pill (Recipes -> Plan) sends it left; moving back sends it right.
 * Within one tab the path's depth decides: pushing a screen counts as moving
 * right, and popping back to a shallower one as moving left.
 */
export function transitionDirection(from: string, to: string): Direction {
  const a = TAB_PATHS.indexOf(tabPath(from) as TabPath);
  const b = TAB_PATHS.indexOf(tabPath(to) as TabPath);
  if (a !== -1 && b !== -1 && a !== b) return b > a ? -1 : 1;
  return depth(to) < depth(from) ? 1 : -1;
}

/**
 * How long the item at `index` waits before it moves. Past the cap items share
 * the last delay and travel together — without that a thirty-row shopping list
 * would spend more than a second just staggering.
 */
export function itemDelay(index: number, phase: Phase): number {
  const { stagger, cap } = phase === 'in' ? ENTER : EXIT;
  return Math.min(Math.max(index, 0), cap) * stagger;
}

/** How long to hold the outgoing screen before committing the new route. */
export function exitDuration(itemCount: number): number {
  return EXIT.duration + itemDelay(itemCount - 1, 'out');
}

/**
 * Cook mode (spec screen 9) is a full-screen route outside the shell, with its
 * own way in and out. Transitions into or out of it commit straight away.
 */
export function isShellRoute(pathname: string): boolean {
  return !/\/cook$/.test(pathname);
}

/**
 * Whether to animate at all. Off when the reader asked for less motion, and off
 * in an environment that cannot run the keyframes anyway (jsdom has no Web
 * Animations API), so tests navigate synchronously.
 */
export function motionEnabled(win: Window & typeof globalThis = window): boolean {
  if (typeof win.matchMedia !== 'function') return false;
  if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return typeof win.Element?.prototype?.animate === 'function';
}
