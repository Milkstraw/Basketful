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
The pill is the one fixed point in frame, and it lights the new tab on the tap
rather than a third of a second later: it reads the router's real location
through `useCurrentPathname`, not the older one still on stage.

## Tokens

Declared once in `src/index.css` under `@theme static`, so retuning the feel
is a single edit.

| Token | Value | Controls |
|---|---|---|
| `--motion-enter-dist` | `28px` | how far below its resting spot an item starts |
| `--motion-enter-dur` | `500ms` | one item's rise |
| `ENTER.stagger` | `40ms` | gap between items, capped at 8 steps |
| `--motion-enter-ease` | `cubic-bezier(0.16, 1, 0.3, 1)` | fast out, long settle |
| `--motion-exit-dist` | `60vw` | how far sideways before an item is gone |
| `--motion-exit-dur` | `250ms` | one item's departure |
| `EXIT.stagger` | `24ms` | gap between items, capped at 5 steps |
| `--motion-exit-ease` | `cubic-bezier(0.32, 0, 0.67, 0)` | slow start, accelerating away |

A tab switch therefore runs 370 ms of exit, then the commit, then an
entrance whose last item lands at 820 ms. The screen reads as full well
before that; only the tail of a long list is still arriving.

The two staggers are not CSS variables: they live in `src/app/motion.ts`,
which needs them in milliseconds to work out how long to hold a leaving
screen. The table lists them here because retuning the feel means touching
all six numbers, wherever each one lives.

**P5-04 retuned this.** The rise was 400 ms and the departure 200 ms with a
20 ms stagger; each item now moves slower while the tail of a long list
arrives sooner. Nothing travels further — only the distances' timing changed.

The caps matter: without them a 30-row shopping list would take 1.2 s just
to stagger. Items past the cap share the last delay and arrive together.

## How it is built

No new dependency (`CLAUDE.md`: nothing beyond §2 without a reason), so no
Framer Motion. CSS keyframes carry the animation; a single component owns
the timing.

- **`src/app/motion.ts`** — pure, tested, no React. `transitionDirection(from,
  to)` returns `1 | -1` from the two pathnames using the tab order plus path
  depth for pushes; `exitDuration(itemCount)` returns the ms to wait before
  committing; `motionEnabled()` decides whether to animate at all.
- **`src/app/PageTransition.tsx`** — `PageTransitions` wraps the route table in
  `App.tsx` and renders `<Routes location={displayed}>`, where `displayed` is
  the outgoing location for as long as its screen is leaving and the live one
  otherwise. `TransitionStage` sits inside `AppShell` around the `<Outlet />`
  and carries `data-page-phase` and `--motion-dir` for the CSS to read. A new path on stage starts scrolled to the top.
- **Numbering the items.** A layout effect walks the stage's children in DOM
  order and sets `--motion-delay` on each. A child carrying `data-motion-group`
  (the recipe grid, the day list, the aisle list, the settings sections) stays
  put and hands its own children over instead, at any depth, so a grid of six
  cards reads as six objects and not one block. Seven containers carry that
  attribute.
- **Late data.** Cards arrive from TanStack Query after the shell paints, and
  the stage is an *ancestor* of the screen — a query resolving inside the page
  re-renders the page without re-rendering the stage. A `MutationObserver` on
  the stage's subtree is what catches those rows. Delays count through the
  items that are not marked yet, so a screen mounting whole staggers from the
  top while a batch landing later staggers among itself rather than inheriting
  the delay of wherever it sits on the page.

- **Three guards (#142).** The stage holds a new screen's entrance at its
  first keyframe (`data-motion-hold`, `animation-play-state: paused`) and
  lets it go two animation frames later, so the rise starts on the first
  painted frame rather than partway through a long render. Once a screen has
  shown a placeholder (`Skeleton`, `data-slot="skeleton"`), what arrives
  while it is up, and what replaces it, is marked `data-motion-item="fade"`
  and fades in place over 200 ms instead of rising a second time; a redirect
  off a placeholder (`/shop` to `/plan/:week/shop`) counts as the same
  entrance. The rule ends when the last placeholder leaves the stage
  (`data-motion-skeleton` comes off), so later arrivals rise as before. And a screen
  told to leave has each item's current opacity and transform recorded
  (`--motion-from-opacity`, `--motion-from-transform`) before the phase
  flips, which `motion-depart` starts from, so an item caught mid-rise does
  not snap to rest first. The stage writes `data-page-phase` itself for that
  reason.

## Accessibility and test notes

- `prefers-reduced-motion: reduce` replaces the whole sequence with a
  160 ms cross-fade and commits the route immediately. Nothing travels.
- The outgoing screen gets `pointer-events: none` the moment it starts to
  leave, so a double tap cannot queue a second navigation.
- A navigation arriving while a screen is still leaving re-aims that screen
  but keeps its original commit deadline (P5-04). The effect re-runs per
  navigation and its cleanup cancels the pending timer, so a fresh
  full-length hold meant each extra tap pushed the commit out by another
  exit: the items had finished departing, the next screen was not mounted,
  and quick tab presses left the stage blank with the entrance spent by the
  time it arrived.
- Marked items carry no `will-change` (P5-04). The mark stays for as long as
  the item is on screen, so the hint never expired and a long list held a
  promoted layer per row, which costs more frames than it saves.
- Motion is **off** when `window.matchMedia` is missing, when it reports
  reduce, or where the Web Animations API is absent. jsdom has neither, so the
  route commits in the same tick and the suite went from 663 to 668 passing
  tests without a change to a single existing one. `PageTransition.test.tsx`
  supplies both to cover the animated path on fake timers.
- A query-string change (a filter chip, a store tab, a sort) is not a move the
  reader made: it does not sweep the screen off, and the stage keeps the marks
  its items already carry, so nothing replays wholesale. That is why the
  stage's key is the path and never `location.key`, which the router mints
  afresh for a query-only entry.
- A redirect (`/plan` -> `/plan/:week`) starts no exit of its own for the
  same reason, and it does not cancel the one already running either: with
  the week cached, the redirect fires in the same tick the tab lands, and
  cancelling there cost every hop onto Plan and Shop its swipe
  (`docs/specs/FIX-redirect-cancels-page-transition.md`). A redirect that
  lands back on the screen being held — a second tap on Plan or Shop, whose
  pill links are `/plan` and `/shop` rather than the path on screen — commits
  at once, like any same-tab tap. A redirect does change the path, so the
  stage re-keys and the new screen rises from delay 0. On a cold Shop tab that
  means the skeleton rises under `/shop` and the real list rises again under
  `/plan/:week/shop`.
- A list that re-orders in place still animates, and the owner has chosen to
  keep that: React moves those nodes rather than recreating them, and a moved
  node restarts its CSS animation. Each card keeps the delay it was marked
  with rather than one for where it now sits, so reversing a twelve-card
  library runs the stagger from the bottom of the page upward. Re-assigning
  delays in reading order whenever the order changes is the fix if that ever
  grates.
- `e2e/motion.spec.ts` checks that a tab switch ends on the right screen with
  every item at `opacity: 1` and no transform, and that a reduced-motion run
  never enters the exit phase — the animation must not be able to strand
  content off-screen.
