# Motion — page transitions

Spec `PLAN.md` §12 is silent on motion, so this file is the decision record
for it. Prototype: `docs/design/motion-prototype.html` (open it in a browser,
or the published copy at https://claude.ai/artifact/2Cg9tNCknnyVCYRpmb51G4).
Build tasks: **P4-01 … P4-04** in `docs/TASKS.md`.

## The behaviour

**On load.** The screen paints empty except the nav pill. Then each item —
top bar, heading, chip row, every recipe card, every day row, every aisle
card — rises 28 px into place and fades in, one 40 ms beat behind the one
before it, so the screen assembles rather than appearing.

**On navigation.** The items on the outgoing screen sweep sideways off the
frame and fade, again staggered, in the direction of travel. Once the last
one is gone the route commits and the new screen rises from the bottom.
The two screens never overlap.

**Direction.** The nav pill's order is the map: Recipes · Plan · Shop ·
Settings. Moving right along it (Recipes → Plan) sends the outgoing screen
**left**; moving back (Plan → Recipes) sends it **right**. A push
(`/recipes` → `/recipes/:id`) counts as moving right; Back counts as moving
left, whichever key the user pressed.

**What never moves.** The nav pill, the page gradient, the offline banner,
and anything inside a Sheet or Dialog — Radix owns those animations already.
The pill is the one fixed point in frame.

## Tokens

Declared once in `src/index.css` under `@theme static`, so retuning the feel
is a single edit.

| Token | Value | Controls |
|---|---|---|
| `--motion-enter-dist` | `28px` | how far below its resting spot an item starts |
| `--motion-enter-dur` | `400ms` | one item's rise |
| `--motion-enter-stagger` | `40ms` | gap between items, capped at 8 steps |
| `--motion-enter-ease` | `cubic-bezier(0.16, 1, 0.3, 1)` | fast out, long settle |
| `--motion-exit-dist` | `60vw` | how far sideways before an item is gone |
| `--motion-exit-dur` | `200ms` | one item's departure |
| `--motion-exit-stagger` | `20ms` | gap between items, capped at 5 steps |
| `--motion-exit-ease` | `cubic-bezier(0.32, 0, 0.67, 0)` | slow start, accelerating away |

A tab switch therefore runs 280 ms of exit, then the commit, then an
entrance whose last item lands at 960 ms. The screen reads as full well
before that; only the tail of a long list is still arriving.

The caps matter: without them a 30-row shopping list would take 1.2 s just
to stagger. Items past the cap share the last delay and arrive together.

## How it is built

No new dependency (`CLAUDE.md`: nothing beyond §2 without a reason), so no
Framer Motion. CSS keyframes carry the animation; a single component owns
the timing.

- **`src/app/motion.ts`** — pure, tested, no React. `transitionDirection(from,
  to)` returns `1 | -1` from the two pathnames using the tab order plus path
  depth for pushes; `exitDuration(itemCount)` returns the ms to wait before
  committing. Vitest per `CLAUDE.md`'s pure-module rule.
- **`src/app/PageTransition.tsx`** — wraps the `<Outlet />` in `AppShell`.
  It holds a `displayed` location in state. When `useLocation()` changes it
  keeps rendering `displayed` with `data-phase="out"` and the direction on a
  CSS variable, then after `exitDuration(...)` commits the new location with
  `data-phase="in"` and resets scroll to the top.
- **Numbering the items.** A `useLayoutEffect` walks the page root's
  children in DOM order and sets `--motion-step` on each. A child carrying
  `data-motion-group` (the recipe grid, the day list, the aisle list) stays
  put and hands its own children over instead, so a grid of six cards reads
  as six objects, not one block. Six pages need that one attribute added.
- **Late data.** Cards arrive from TanStack Query after the shell paints.
  CSS animations run on insertion, so a row that lands late rises in on its
  own rather than popping — no extra work, and it is the behaviour we want.

## Accessibility and test notes

- `prefers-reduced-motion: reduce` replaces the whole sequence with a
  160 ms cross-fade and commits the route immediately. Nothing travels.
- The outgoing screen gets `pointer-events: none` the moment it starts to
  leave, so a double tap cannot queue a second navigation.
- Motion is **off** when `window.matchMedia` is missing or reports reduce,
  which is also what keeps the jsdom suite synchronous: the route commits in
  the same tick, so existing tests that click a link and assert immediately
  keep passing. Run the full suite when wiring `PageTransition` and fix any
  test that turns out to depend on real timers rather than loosening this.
- `e2e/` gets one Playwright check that a tab switch ends on the right
  screen with every item at `opacity: 1` and no transform — the animation
  must not be able to strand content off-screen.
