# Basketful style guide

How Basketful looks, moves, reads, and is written: one reference for anyone
changing a screen, a sentence, or a line of code.

|                    |                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------- |
| **Issue**          | [#138](https://github.com/Milkstraw/Grocery-List/issues/138)                            |
| **Product spec**   | [`PLAN.md` §12 Design](../PLAN.md#12-design) decides; this guide explains and applies   |
| **Where values live** | [`src/index.css`](../src/index.css) (`@theme static`)                                 |
| **Live examples**  | `/_tokens` in a dev build (see [Live reference](#live-reference))                       |
| **Kept honest by** | [`src/app/styleGuide.test.ts`](../src/app/styleGuide.test.ts)                            |

## Contents

1. [How to use this guide](#1-how-to-use-this-guide)
2. [Principles](#2-principles)
3. [Brand](#3-brand)
4. [Color](#4-color)
5. [Typography](#5-typography)
6. [Layout and spacing](#6-layout-and-spacing)
7. [Shape and elevation](#7-shape-and-elevation)
8. [Iconography](#8-iconography)
9. [Components](#9-components)
10. [Patterns](#10-patterns)
11. [Motion](#11-motion)
12. [Accessibility](#12-accessibility)
13. [Voice and copy](#13-voice-and-copy)
14. [Code style](#14-code-style)
15. [Writing for the repo](#15-writing-for-the-repo)

---

## 1. How to use this guide

A rule nobody can find gets broken by accident. This file collects every
style rule in one place and links to where each one comes from.

**Authority.** If two sources disagree, this is the order:

1. **`PLAN.md`** decides what the product does and the design values in §12.
   This guide never overrules it. Where the code differs from §12, the guide
   says what ships and links the issue that settles it.
2. **`src/index.css`** is where the values live. Components use its tokens,
   never copies of them.
3. **This guide** explains the rules, shows how to apply them, and records
   decisions §12 is silent on (dark values, contrast, copy, code).
4. **`CLAUDE.md`** is the process rulebook: issues, branches, the push gate.
   This guide repeats its style rules so they are in one place, and
   `CLAUDE.md` still wins on process.

**Words used here.** _Must_ is a rule a reviewer blocks on. _Should_ is the
default, which needs a reason to break. _Proposed_ marks a rule with no
precedent in the app yet. The owner accepts or strikes it, and until then it
is a suggestion.

**Changing a value.** Edit the token in `src/index.css`, update its row in
[Color tokens](#41-tokens) or the relevant table here, re-run `npm test`, and
look at `/_tokens` in both themes. The test fails if a documented color or a
contrast ratio no longer matches the CSS.

### Live reference

`npm run dev`, then open `http://localhost:5173/_tokens`. The route is
dev-only (`src/App.tsx`) and renders every color token, read back from the
CSS so it cannot drift ([`TokensPage.tsx`](../src/app/TokensPage.tsx)). It
also shows every shadcn primitive in its restyled form
([`ComponentsGallery.tsx`](../src/app/ComponentsGallery.tsx)) and a motion
playground. Use it to check a change in both themes before opening a PR.

---

## 2. Principles

Everything below follows from these principles. When a case is not covered,
decide from them.

1. **Thumb-first, in the store.** The shopping list is used one-handed in a
   moving aisle. Every control a thumb hits is at least 48 × 48 px, the
   important ones sit low on the screen, and nothing needs precision.
2. **Soft and warm, not decorative.** A blush ground, large pastel cards and
   generous radii make the app feel like a kitchen notebook. Decoration never
   costs tap size or contrast (§12).
3. **One black thing.** Ink fill is reserved for the primary action and the
   active tab. If two things on a screen are black, one of them is wrong.
4. **Olive means done.** Olive is the "on", "checked" and "finished" color.
   Do not use it for decoration or for anything that is not a state.
5. **Undo over confirm.** Mistakes are cheap to reverse, so the app does not
   ask "are you sure?". A dialog is for the few actions that cannot be undone
   ([Undo and confirm](#103-undo-and-confirm)).
6. **The household's words.** Copy says what a person at the counter would
   say. It never mentions the database, the server or the code.
7. **Calm under failure.** Offline, loading and errors are designed states,
   not afterthoughts. Every list screen has all four
   ([States](#104-states)).

---

## 3. Brand

The brand is small on purpose: a name, a basket and one olive. Used the same
way everywhere, that is enough to make the app recognisable on a home screen.

| Element        | Value                                                                                        | Source                                                    |
| -------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Name           | **Basketful**. One word, capital B, never "BasketFul" or "basketful" in UI                   | `APP_NAME` in `src/app/constants.ts`                      |
| App icon       | A white outlined basket on an olive (`#8B9B6C`) rounded square                               | `public/icons/icon-192.png`, `icon-512.png`               |
| In-app mark    | The same basket as a 36 px olive outline, no square, 1.8 stroke, in the top bar              | `BasketMark` in `src/components/LogoMark.tsx`             |
| Full logo      | The icon PNG at 26–44 px (sign-in, home page)                                                | `LogoMark` in `src/components/LogoMark.tsx`               |
| PWA            | `display: standalone`, theme color olive, background `#F4EDE8`, orientation not locked       | `public/manifest.webmanifest`                             |
| Browser chrome | `<meta name="theme-color" content="#F4EDE8">`                                                | `index.html`                                              |

- The mark is drawn, never typed. Do not set "Basketful" in a display face
  as a logo.
- Do not recolor the icon, put it on a tint, or add a shadow to it.
- The full name of each mockup and the app icon artboard are in
  [`docs/design/mockups/`](design/mockups/). The canvas is the visual source
  of truth (§12).

---

## 4. Color

Color carries meaning here: ink for the main action, olive for done, tints
for grouping. Pick by role, never by "what looks nice".

### 4.1 Tokens

Every color is a CSS variable in `@theme static` in `src/index.css`. Tailwind
exposes each one as `bg-*`, `text-*`, `border-*` and `ring-*`, for example
`bg-surface` or `text-olive-ink`. Light and dark live in one declaration,
`light-dark(light, dark)`, so the two palettes cannot drift apart. `olive` is
the brand color from the icon and is the same in both themes.

The table is checked against `src/index.css` by `npm test`. Hex is uppercase
here and lowercase in the CSS. The test ignores case.

**Core**

| Token       | Light     | Dark      | Use                                                                         |
| ----------- | --------- | --------- | --------------------------------------------------------------------------- |
| `bg-top`    | `#F4EDE8` | `#1E1915` | Page gradient, top. Also the `<html>` color behind the status bar           |
| `bg-bottom` | `#F1E8E3` | `#181311` | Page gradient, bottom                                                       |
| `surface`   | `#FFFFFF` | `#2B2622` | Cards that hold lists, the nav pill, circle buttons, sheets, dialogs, toasts |
| `ink`       | `#1E1B18` | `#F1EDEA` | Primary text, the primary button, the active tab                            |
| `muted`     | `#8A817A` | `#B7ACA4` | Eyebrows, secondary text, placeholders, checked-off rows                    |
| `olive`     | `#8B9B6C` | `#8B9B6C` | Checked, on, done; the secondary action circle; focus rings                 |
| `olive-ink` | `#5F6B44` | `#B9CA91` | Ingredient quantities, text links, link hover                               |
| `sand`      | `#E3D9D0` | `#3F3831` | Off switch, hairlines, skeletons, hover on white buttons                    |
| `blush`     | `#F2DCD1` | `#3E2F28` | Quick-add field, "on this list" card, source-link chip, "edited" badge       |
| `warn`      | `#B9541B` | `#E28C5A` | "optional" badge text                                                       |
| `warn-line` | `#E4B79E` | `#634636` | "optional" badge dashed outline                                             |
| `danger`    | `#B3261E` | `#E17670` | Delete, destructive confirms, the `aria-invalid` ring on a field            |

**Recipe card tints.** These are assigned round-robin when a recipe is
created and can be changed on the recipe page ("Card color"). The index is
`recipes.tint`, and the class names come from `src/features/recipes/tints.ts`.
Each tint has a darker `-circle` shade for the card's arrow button.

| Token                  | Light     | Dark      | Use                     |
| ---------------------- | --------- | --------- | ----------------------- |
| `card-lavender`        | `#C9CCF2` | `#31345E` | Tint 1                  |
| `card-lavender-circle` | `#B4B8EA` | `#3D417B` | Tint 1 arrow circle     |
| `card-yellow`          | `#F1E284` | `#433D19` | Tint 2                  |
| `card-yellow-circle`   | `#E6D66A` | `#625A22` | Tint 2 arrow circle     |
| `card-sage`            | `#C6DED6` | `#314941` | Tint 3; servings stepper |
| `card-sage-circle`     | `#AFCFC4` | `#406457` | Tint 3 arrow circle     |
| `card-blush`           | `#F2DCD1` | `#563C2E` | Tint 4                  |
| `card-blush-circle`    | `#EACBBC` | `#724D3B` | Tint 4 arrow circle     |
| `card-lilac`           | `#B7B9E8` | `#363763` | Tint 5                  |
| `card-lilac-circle`    | `#A3A6DF` | `#424580` | Tint 5 arrow circle     |
| `card-coral`           | `#E2977F` | `#673F32` | Tint 6                  |
| `card-coral-circle`    | `#D5866D` | `#864D3C` | Tint 6 arrow circle     |

**Aisle tints.** Shopping-list aisle cards use these. They are lighter than
the recipe tints so rows stay readable. The tint belongs to the aisle, not
the store, so Produce is the same green at every store. An aisle the user
adds gets `surface`. The mapping is `AISLE_TINTS` in
`src/features/plans/shop.ts`.

| Token              | Light     | Dark      | Use                     |
| ------------------ | --------- | --------- | ----------------------- |
| `aisle-produce`    | `#D5E6CF` | `#2E3D29` | Produce (leaf green)    |
| `aisle-meat`       | `#F5D4CA` | `#50332B` | Meat & Seafood (rosy)   |
| `aisle-dairy`      | `#F8EDC2` | `#302B17` | Dairy & Eggs (cream)    |
| `aisle-bakery`     | `#EEDFC4` | `#332C1F` | Bakery (wheat)          |
| `aisle-deli`       | `#F6DCC6` | `#3C2D20` | Deli (peach)            |
| `aisle-frozen`     | `#D6DEF4` | `#2C354E` | Frozen (icy blue)       |
| `aisle-pantry`     | `#ECE3D4` | `#423A2E` | Pantry (sand)           |
| `aisle-canned`     | `#E0DDF0` | `#393550` | Canned (lilac)          |
| `aisle-spices`     | `#F0CFC0` | `#50362B` | Spices (terracotta)     |
| `aisle-beverages`  | `#CFE5E3` | `#21302F` | Beverages (aqua)        |
| `aisle-household`  | `#E3E4EC` | `#363845` | Household (grey-blue)   |
| `aisle-other`      | `#FFFFFF` | `#2B2622` | Other, and user aisles  |

**shadcn aliases.** The generated primitives use shadcn's semantic names.
`@theme inline` maps those names onto the tokens above, so a primitive picks
up the palette without per-file edits. Use the Basketful names in feature
code.

| shadcn name                           | Maps to   |
| ------------------------------------- | --------- |
| `background`, `card`, `popover`       | `surface` |
| `foreground`, `*-foreground`          | `ink`     |
| `primary`                             | `ink`     |
| `primary-foreground`                  | `surface` |
| `secondary`, `accent`, `border`, `input` | `sand` |
| `muted-foreground`                    | `muted`   |
| `destructive`                         | `danger`  |
| `ring`                                | `olive`   |

### 4.2 Dark mode

- Dark mode follows the system by default. Settings → Theme can pin it to
  light or dark per device (`src/lib/theme.ts`, stored in `localStorage` as
  `basketful-theme`). The pin is `data-theme` on `<html>`, which sets
  `color-scheme`, which `light-dark()` reads. There is no `.dark` class.
- Dark values keep each token's hue and drop its lightness (§12). A new
  token must give both values in one `light-dark()`.
- Never write a color that only works in one theme. A raw hex in a component
  is a bug, because it cannot follow the theme
  ([#140](https://github.com/Milkstraw/Grocery-List/issues/140)).

### 4.3 Using color

- **Text** is `ink`. Secondary text is `muted` on neutral grounds. Meta text
  on a recipe card is `ink` at 70% (`text-ink/70`), and an aisle label is
  `ink` at 60% (`text-ink/60`). Don't put `muted` on a tint in new work: it
  misses AA on every tint in light mode. The shopping list's checked rows and
  "check pantry" badge do it today, tracked in
  [#139](https://github.com/Milkstraw/Grocery-List/issues/139).
- **One ink fill per screen**: the primary button or the active tab.
- **Olive** marks state: a ticked checkbox, an on switch, the secondary action
  circle, focus rings. It is never used as a background for reading.
- **Tints** group things. A recipe card wears its recipe's tint and an aisle
  card wears its aisle's tint. Do not invent new tints for emphasis.
- **Danger** appears only on destructive actions and invalid fields. The
  destructive button is `danger` text on a 10% `danger` fill, not a solid red
  block.
- **Opacity steps in use:** `ink/8` (row dividers), `ink/18` (checkbox ring),
  `ink/60`, `ink/70`, `ink/85` (primary hover), `blush/60`, `danger/10`,
  `danger/20`, `ring/50` (focus). Reuse these rather than adding new steps.

### 4.4 Contrast

Measured from the shipped tokens with WCAG 2.2 relative luminance
(`src/lib/color/contrast.ts`). Ratios are rounded down to two places, so a
row marked `below` never shows its minimum. Text needs **4.5** (body) and
controls and icons need **3.0** (non-text). Nothing in Basketful is large
enough to count as large text except page headings.

`ink@70` means ink at 70% opacity over the background. `danger@10` means a 10%
danger fill over `surface`. `npm test` recomputes every row and fails if the
numbers or the status drift.

**Rows marked `below` are not allowed in new work.** The ones the app ships
today are tracked in [#139](https://github.com/Milkstraw/Grocery-List/issues/139).
The largest is `muted` in light mode, which misses AA on every background.

**Text on neutral grounds**

| Text | On | Light | Dark | Min | Status |
| ---- | -- | ----- | ---- | --- | ------ |
| `ink` | `bg-top` | 14.79 | 14.97 | 4.5 | ok |
| `ink` | `bg-bottom` | 14.19 | 15.82 | 4.5 | ok |
| `ink` | `surface` | 17.14 | 12.85 | 4.5 | ok |
| `ink` | `sand` | 12.32 | 9.90 | 4.5 | ok |
| `ink` | `blush` | 13.00 | 10.98 | 4.5 | ok |
| `muted` | `bg-top` | 3.29 | 7.84 | 4.5 | below |
| `muted` | `bg-bottom` | 3.16 | 8.28 | 4.5 | below |
| `muted` | `surface` | 3.81 | 6.73 | 4.5 | below |
| `muted` | `sand` | 2.74 | 5.18 | 4.5 | below |
| `muted` | `blush` | 2.89 | 5.75 | 4.5 | below |
| `ink@60` | `surface` | 4.52 | 5.57 | 4.5 | ok |
| `olive-ink` | `surface` | 5.71 | 8.49 | 4.5 | ok |
| `olive-ink` | `bg-top` | 4.93 | 9.89 | 4.5 | ok |
| `olive-ink` | `blush` | 4.33 | 7.25 | 4.5 | below |
| `warn` | `surface` | 4.83 | 5.79 | 4.5 | ok |
| `warn` | `bg-top` | 4.16 | 6.74 | 4.5 | below |
| `danger` | `surface` | 6.53 | 5.00 | 4.5 | ok |
| `danger` | `bg-top` | 5.64 | 5.83 | 4.5 | ok |
| `danger` | `danger@10` | 5.53 | 4.33 | 4.5 | below |
| `surface` | `ink` | 17.14 | 12.85 | 4.5 | ok |
| `surface` | `olive` | 2.99 | 4.99 | 4.5 | below |

**Text on recipe cards**

| Text | On | Light | Dark | Min | Status |
| ---- | -- | ----- | ---- | --- | ------ |
| `ink` | `card-lavender` | 10.93 | 10.11 | 4.5 | ok |
| `ink@70` | `card-lavender` | 5.07 | 5.82 | 4.5 | ok |
| `ink` | `card-yellow` | 13.02 | 9.39 | 4.5 | ok |
| `ink@70` | `card-yellow` | 5.52 | 5.52 | 4.5 | ok |
| `ink` | `card-sage` | 12.09 | 8.35 | 4.5 | ok |
| `ink@70` | `card-sage` | 5.31 | 5.04 | 4.5 | ok |
| `ink` | `card-blush` | 13.00 | 8.66 | 4.5 | ok |
| `ink@70` | `card-blush` | 5.51 | 5.19 | 4.5 | ok |
| `ink` | `card-lilac` | 9.07 | 9.57 | 4.5 | ok |
| `ink@70` | `card-lilac` | 4.59 | 5.59 | 4.5 | ok |
| `ink` | `card-coral` | 7.31 | 7.73 | 4.5 | ok |
| `ink@70` | `card-coral` | 4.05 | 4.73 | 4.5 | below |

**Text on aisle cards**

| Text | On | Light | Dark | Min | Status |
| ---- | -- | ----- | ---- | --- | ------ |
| `ink` | `aisle-produce` | 13.09 | 9.93 | 4.5 | ok |
| `ink@60` | `aisle-produce` | 4.12 | 4.72 | 4.5 | below |
| `muted` | `aisle-produce` | 2.91 | 5.20 | 4.5 | below |
| `warn` | `aisle-produce` | 3.69 | 4.47 | 4.5 | below |
| `ink` | `aisle-meat` | 12.36 | 9.75 | 4.5 | ok |
| `ink@60` | `aisle-meat` | 4.02 | 4.65 | 4.5 | below |
| `muted` | `aisle-meat` | 2.75 | 5.10 | 4.5 | below |
| `warn` | `aisle-meat` | 3.48 | 4.39 | 4.5 | below |
| `ink` | `aisle-dairy` | 14.59 | 12.16 | 4.5 | ok |
| `ink@60` | `aisle-dairy` | 4.27 | 5.37 | 4.5 | below |
| `muted` | `aisle-dairy` | 3.25 | 6.37 | 4.5 | below |
| `warn` | `aisle-dairy` | 4.11 | 5.48 | 4.5 | below |
| `ink` | `aisle-bakery` | 13.04 | 11.86 | 4.5 | ok |
| `ink@60` | `aisle-bakery` | 4.11 | 5.31 | 4.5 | below |
| `muted` | `aisle-bakery` | 2.90 | 6.21 | 4.5 | below |
| `warn` | `aisle-bakery` | 3.67 | 5.34 | 4.5 | below |
| `ink` | `aisle-deli` | 13.03 | 11.35 | 4.5 | ok |
| `ink@60` | `aisle-deli` | 4.11 | 5.14 | 4.5 | below |
| `muted` | `aisle-deli` | 2.90 | 5.94 | 4.5 | below |
| `warn` | `aisle-deli` | 3.67 | 5.12 | 4.5 | below |
| `ink` | `aisle-frozen` | 12.74 | 10.45 | 4.5 | ok |
| `ink@60` | `aisle-frozen` | 4.06 | 4.84 | 4.5 | below |
| `muted` | `aisle-frozen` | 2.83 | 5.47 | 4.5 | below |
| `warn` | `aisle-frozen` | 3.59 | 4.71 | 4.5 | below |
| `ink` | `aisle-pantry` | 13.47 | 9.61 | 4.5 | ok |
| `ink@60` | `aisle-pantry` | 4.15 | 4.59 | 4.5 | below |
| `muted` | `aisle-pantry` | 2.99 | 5.03 | 4.5 | below |
| `warn` | `aisle-pantry` | 3.79 | 4.33 | 4.5 | below |
| `ink` | `aisle-canned` | 12.87 | 10.02 | 4.5 | ok |
| `ink@60` | `aisle-canned` | 4.06 | 4.71 | 4.5 | below |
| `muted` | `aisle-canned` | 2.86 | 5.25 | 4.5 | below |
| `warn` | `aisle-canned` | 3.62 | 4.52 | 4.5 | below |
| `ink` | `aisle-spices` | 11.74 | 9.47 | 4.5 | ok |
| `ink@60` | `aisle-spices` | 3.94 | 4.55 | 4.5 | below |
| `muted` | `aisle-spices` | 2.61 | 4.96 | 4.5 | below |
| `warn` | `aisle-spices` | 3.31 | 4.27 | 4.5 | below |
| `ink` | `aisle-beverages` | 13.03 | 11.80 | 4.5 | ok |
| `ink@60` | `aisle-beverages` | 4.09 | 5.26 | 4.5 | below |
| `muted` | `aisle-beverages` | 2.90 | 6.18 | 4.5 | below |
| `warn` | `aisle-beverages` | 3.67 | 5.32 | 4.5 | below |
| `ink` | `aisle-household` | 13.52 | 9.97 | 4.5 | ok |
| `ink@60` | `aisle-household` | 4.17 | 4.73 | 4.5 | below |
| `muted` | `aisle-household` | 3.01 | 5.22 | 4.5 | below |
| `warn` | `aisle-household` | 3.81 | 4.49 | 4.5 | below |
| `ink` | `aisle-other` | 17.14 | 12.85 | 4.5 | ok |
| `ink@60` | `aisle-other` | 4.52 | 5.57 | 4.5 | ok |
| `muted` | `aisle-other` | 3.81 | 6.73 | 4.5 | below |
| `warn` | `aisle-other` | 4.83 | 5.79 | 4.5 | ok |

**Controls and icons**

| Mark | On | Light | Dark | Min | Status |
| ---- | -- | ----- | ---- | --- | ------ |
| `olive` | `surface` | 2.99 | 4.99 | 3.0 | below |
| `olive` | `bg-top` | 2.58 | 5.81 | 3.0 | below |
| `surface` | `olive` | 2.99 | 4.99 | 3.0 | below |
| `ink@18` | `surface` | 1.45 | 1.71 | 3.0 | below |
| `sand` | `surface` | 1.39 | 1.29 | 3.0 | below |
| `ink` | `card-lavender-circle` | 8.96 | 8.05 | 3.0 | ok |
| `ink` | `card-yellow-circle` | 11.58 | 6.00 | 3.0 | ok |
| `ink` | `card-sage-circle` | 10.23 | 5.67 | 3.0 | ok |
| `ink` | `card-blush-circle` | 11.23 | 6.35 | 3.0 | ok |
| `ink` | `card-lilac-circle` | 7.40 | 7.53 | 3.0 | ok |
| `ink` | `card-coral-circle` | 6.08 | 5.74 | 3.0 | ok |

What the control rows are: `olive` on `surface` is the ticked checkbox and on
switch; `olive` on `bg-top` is the basket mark; `surface` on `olive` is the
check inside a ticked checkbox and the icon on the olive circle; `ink@18` on
`surface` is the unticked checkbox ring; `sand` on `surface` is the off
switch track; `ink` on each circle is the recipe card's arrow.

---

## 5. Typography

One family at four weights, sized for reading at arm's length. A heading
mixes a regular phrase with a bold one so the page reads like a sentence.

### 5.1 Family

**Outfit**, self-hosted from `@fontsource/outfit` (Latin subset, weights 400,
500, 600, 700, imported at the top of `src/index.css`). Fallback stack:
`'Avenir Next', 'Segoe UI', system-ui, sans-serif`. Do not load another face
or another weight.

### 5.2 Scale

Each role is a Tailwind `text-*` utility that carries its size, weight,
line-height and tracking together. Use the role, not a pixel size.

| Role         | Class            | Size  | Weight | Other                                   | Use                                       |
| ------------ | ---------------- | ----- | ------ | --------------------------------------- | ----------------------------------------- |
| Eyebrow      | `text-eyebrow`   | 13 px | 500    | `text-muted`                            | Context above a heading: "Shopping · Sep 14 – 20" |
| Heading      | `text-heading`   | 30 px | 400    | line-height 1.15, tracking −0.3 px      | One per screen, as `<h1>`                 |
| Card title   | `text-card-title`| 17 px | 600    |                                         | Recipe card, sheet and dialog titles      |
| Body         | `text-body`      | 15 px | 400    | the `<body>` default                    | Paragraphs, descriptions                  |
| Row          | `text-row`       | 17 px | 400    |                                         | List rows, empty-state sentences          |
| Input        | `text-(length:--text-input)` via `FORM_TEXT` | 16 px | 400 | never smaller                | Every input, textarea, native select      |
| Button       | `text-button`    | 15 px | 600    |                                         | Buttons, segmented control                |
| Section label| `text-label`     | 13 px | 600    | tracking 0.6 px, add `uppercase`        | "PRODUCE", settings section titles        |
| Meta         | `text-meta`      | 12 px | 400    |                                         | Card meta, badges, error codes            |
| Cook step    | `text-cook`      | 22 px | 400    |                                         | Cook mode steps                           |

§12 gives card titles as "16–17 px". The token ships 17. Sizes outside this
scale (`text-[14px]` and others) exist in the code today and are tracked in
[#140](https://github.com/Milkstraw/Grocery-List/issues/140). Do not add more.

### 5.3 Rules

- **Headings mix weights.** The key phrase is bold:
  `Something for <b className="font-bold">any weeknight</b>`
  (`LibraryBrowser.tsx`), `3 dinners <b>planned</b>` (`PlanPage.tsx`). Bold
  the words that change or matter. A heading that is all one word is all bold
  ("**Admin**").
- **Every screen has one `<h1>`**, preceded by an eyebrow when there is
  useful context: a section name, a date range, a count.
- **Form fields are 16 px, always.** iOS zooms the page when a field under
  16 px gets focus and never zooms back out (#78). Use `FORM_TEXT` from
  `src/components/formText.ts`. Do not write a bare `text-input`, because `cn`
  would read it as a color and drop it.
- **Numbers in lists use tabular figures** (`tabular-nums`) so quantities
  line up.
- **Line length.** Sentences in empty states cap at about 28 characters per
  line (`max-w-[28ch]`). Paragraphs should not run past the 720 px column.
- **No all-caps except section labels and the day abbreviations** on the plan
  ("SUN"). Never all-caps a sentence.
- **Truncate, don't wrap, in fixed-height cards.** Recipe titles clamp to two
  lines (`line-clamp-2`) and the rearrange sheet clamps to one.

---

## 6. Layout and spacing

Spacing is on a 4 px grid, and Tailwind's spacing scale is that grid
(`gap-2` = 8 px, `gap-3` = 12 px). Pick from the steps below and don't
compute new ones.

### 6.1 The frame

| Thing                 | Phone (< 768 px)                                    | Desktop (`md`, ≥ 768 px)            |
| --------------------- | --------------------------------------------------- | ----------------------------------- |
| Content column        | full width, `max-w-[720px]`, centred                | the same                            |
| Side gutters          | 24 px (`px-6`)                                      | 32 px (`md:px-8`)                   |
| Navigation            | floating pill, 22 px above the safe area            | left rail, vertically centred, 32 px from the edge |
| Bottom padding        | 112 px plus the safe area, so content clears the pill | 32 px                             |
| Top                   | 16 px (`pt-4`), then the 44 px top bar              | the same                            |

The frame is `AppShell` in `src/app/AppShell.tsx`. Screens render inside it
and do not set their own gutters.

**Safe areas.** Anything pinned to the bottom edge adds
`env(safe-area-inset-bottom)`. That covers the nav pill, sheet padding
(`pb-[max(24px,env(safe-area-inset-bottom))]`) and the page's bottom padding.
`index.html` sets `viewport-fit=cover`.

### 6.2 Rhythm

| Between                         | Space | Class       |
| ------------------------------- | ----- | ----------- |
| Page sections                   | 20 px | `gap-5` / `my-5` |
| Cards in a grid                 | 12 px | `gap-3`     |
| Aisle cards on the list         | 12 px | `gap-3`     |
| Plan rows                       | 8 px  | `gap-2`     |
| Eyebrow and heading             | 8 px  | `gap-2`     |
| Icon and its label              | 6–8 px| `gap-1.5` / `gap-2` |
| Inside a card                   | 18 px | `p-[18px]`  |
| Inside an aisle card            | 16 px top, 18 px sides | `pt-4 px-4.5` |
| Inside a sheet                  | 24 px | `p-6`       |

### 6.3 Grids

The library is two columns on phones and three from `md`
(`grid-cols-2 md:grid-cols-3`), with a 12 px gap. Lists are one column.
Nothing else uses a grid.

### 6.4 Touch

- **48 × 48 px minimum** for every control a thumb hits in the store (§12,
  `CLAUDE.md`). When the visible control is smaller, the hit area is padded
  out to 48:
  - The checkbox is a 28 px circle with an `::after` pad, inside a full-width
    52 px row.
  - The switch is 40 × 24 inside a 48 px button.
  - The stepper circles are 32 px, each inside a 48 px button.
  - The error code is one line of 12 px text with `min-h-12`.
- Primary buttons are 52 px tall, top-bar circles 44 px and nav tabs 56 px.
- `touch-action: manipulation` on `<html>` removes double-tap zoom and the
  tap delay (#78). Don't re-enable either.
- Two adjacent targets do not overlap their hit areas.

---

## 7. Shape and elevation

Round corners and flat color do the work that borders and shadows do in
other apps.

### 7.1 Radii

| Token          | Value | Class            | Use                                             |
| -------------- | ----- | ---------------- | ----------------------------------------------- |
| `radius-card`  | 24 px | `rounded-card`   | Cards, aisle cards, banners, sheet top corners  |
| `radius-pill`  | 26 px | `rounded-pill`   | Buttons, inputs, quick-add, segmented control   |
| `radius-chip`  | 22 px | `rounded-chip`   | Chips, the stepper                              |
| `radius-tab`   | 20 px | `rounded-tab`    | Active nav tab, plan cards, textareas, toasts   |
| `radius-thumb` | 18 px | `rounded-thumb`  | Photo thumbnails, skeleton default              |
| full           | —     | `rounded-full`   | Circle buttons, checkbox, switch, badges        |

Nested corners get smaller toward the inside: a 56 px thumb at 18 px sits
inside a 20 px plan card. The nav pill's 30 px radius has no token yet
([#140](https://github.com/Milkstraw/Grocery-List/issues/140)).

### 7.2 Elevation

Two shadows, and only these:

| Token             | Value                               | Use                                           |
| ----------------- | ----------------------------------- | --------------------------------------------- |
| `shadow-nav`      | `0 8px 24px rgba(30,27,24,0.10)`    | Nav pill, sheets, toasts: things that float   |
| `shadow-hairline` | `0 0 0 1px rgba(30,27,24,0.06)`     | White circle buttons on a white-ish ground    |

- **Cards have no border and no shadow** (§12). A card is separated by its
  tint and the space around it.
- **Overlays** behind sheets and dialogs are `bg-black/10` with a light
  backdrop blur.
- **Stacking:** page content, then the nav pill (`z-40`), then overlays,
  sheets, dialogs and menus (`z-50`). Don't add new z-index values.
- **Dividers** inside a card are `divide-ink/8` hairlines. Don't use them
  between cards.

---

## 8. Iconography

Icons are the only illustration the app has, so they stay consistent.

- **Lucide only** (`lucide-react`). No emoji anywhere in the UI, no other
  icon set, no inline SVG except the brand mark (`CLAUDE.md`).
- **1.8 px stroke**, set globally by `.lucide { stroke-width: 1.8 }` in
  `src/index.css`. Because that is a CSS rule, it beats Lucide's
  `strokeWidth` prop, which is only an SVG attribute. So a per-icon
  `strokeWidth` has no effect. The checkbox asks for a 2.5 tick and gets 1.8
  ([#140](https://github.com/Milkstraw/Grocery-List/issues/140)). A real
  exception needs a class (`[&_svg]:stroke-[2.5]`).
- **Sizes in use:**

  | Size  | Class          | Where                                  |
  | ----- | -------------- | -------------------------------------- |
  | 12 px | `size-3`       | Inside badges                          |
  | 16 px | `size-4`       | Inline with meta text, toasts, stepper |
  | 20 px | `size-5`       | Buttons (the Button default)           |
  | 22 px | `size-[22px]`  | Nav tabs                               |
  | 32 px | `size-8`       | Empty states                           |

- **Color follows text** (`currentColor`). An icon is `ink`, `muted`, or
  the color of the button it sits in.
- **Icon-only controls carry an `aria-label`** naming the action
  ([Accessibility](#12-accessibility)). Decorative icons next to text get
  `aria-hidden`.
- **The same thing gets the same icon everywhere.** Recipes `BookOpen`, Plan
  `CalendarDays`, Shop `ShoppingBasket`, Settings `Settings`, Back
  `ArrowLeft`, Add `Plus`, Search `Search`, More `MoreHorizontal`, pantry
  `Package`, off night `Moon`, cook mode `ChefHat`.

---

## 9. Components

Every component below exists. Use it before building a new one. A new shared
component goes in `src/components/`, and only primitives generated by shadcn
go in `src/components/ui/`.

States common to every interactive component:

| State     | Treatment                                                         |
| --------- | ----------------------------------------------------------------- |
| Hover     | One step darker or a `sand` wash. Desktop only; never the only cue |
| Pressed   | Buttons shift down 1 px (`active:translate-y-px`)                 |
| Focus     | `focus-visible:ring-3 ring-ring/50`, a 3 px olive ring at 50%. Destructive uses `ring-danger/30` |
| Disabled  | 50% opacity, no pointer events. Stepper minus at 40%              |
| Invalid   | `aria-invalid` gives a 2 px `danger/40` ring                      |

### 9.1 Primitives (`src/components/ui/`)

These are shadcn/ui components on Radix, restyled to the tokens. Each sets
`data-slot`, takes `className`, and is merged with `cn`.

**Button** (`button.tsx`)

| Variant       | Look                                       | Use                                    |
| ------------- | ------------------------------------------ | -------------------------------------- |
| `default`     | Ink fill, surface text                     | The one primary action on a screen     |
| `olive`       | Olive fill, surface text                   | The secondary action circle beside it  |
| `surface`     | White, hairline shadow                     | Secondary actions, top-bar circles     |
| `ghost`       | No fill, `sand` on hover                   | Tertiary actions inside sheets         |
| `destructive` | `danger` text on 10% `danger`              | Delete, in a confirm dialog            |
| `link`        | Ink text, underline on hover               | Inline actions in text                 |

| Size      | Dimensions                 | Use                         |
| --------- | -------------------------- | --------------------------- |
| `default` | 52 px tall, 24 px padding  | Pill buttons                |
| `sm`      | 40 px tall                 | Inside cards and banners only (Retry), never a store control |
| `icon`    | 52 px circle               | Olive secondary circle      |
| `circle`  | 44 px circle               | Top-bar actions, back, close |

Do: one `default` per screen; label buttons with a verb. Don't: an
`olive` button with words on it in new work. White on olive is below AA in
light mode ([#139](https://github.com/Milkstraw/Grocery-List/issues/139)).

**Badge** (`badge.tsx`). 20 px tall, `text-meta` (12 px), full radius.

| Variant    | Look                                    | Meaning                                      |
| ---------- | --------------------------------------- | -------------------------------------------- |
| `optional` | `warn` text, dashed `warn-line` outline | Optional in every recipe that uses it        |
| `pantry`   | `muted` text with `Package` icon        | A staple: "check pantry"                     |
| `edited`   | `olive-ink` on `blush`                  | The household has its own version            |
| `auto`     | `muted` text, dotted outline            | A diet tag that was detected, not confirmed  |
| `default`  | Ink fill                                | Not used in features yet                     |

Badge text is lowercase ("optional", "check pantry") because it reads as an
annotation, not a label.

**Checkbox** (`checkbox.tsx`). A 28 px circle, white with an `ink/18` ring.
Ticked, it is an olive fill with a white tick. Always inside a full-width row
that is the real tap target.

**Input** (`input.tsx`). A 48 px white pill, 16 px padding, `FORM_TEXT`,
`muted` placeholder. The quick-add field puts it transparent inside a blush
pill.

**Textarea** (`src/components/Textarea.tsx`). The multi-line sibling of
Input: white, `rounded-tab`, at least 128 px tall, the same focus ring.

**Tabs / segmented control** (`tabs.tsx`). A white pill with 5 px padding.
Each segment is 42 px tall, `ink/60` text, and the selected one is an ink
fill with surface text. Use it for the version switcher and store tabs:
switching between views of the same thing.

**Sheet** (`sheet.tsx`). Slides up from the bottom by default with
`rounded-t-card`, 24 px padding, padding for the safe area, and `shadow-nav`.
It has a title (`text-card-title`), a one-line description, and a close
button. Pickers, item details and anything with more than one choice go in
a sheet.

**Dialog** (`dialog.tsx`). A centred white card. Only for confirms that
cannot be undone and for small forms that must interrupt, like renaming a
store ([Undo and confirm](#103-undo-and-confirm)). Footer buttons stack below
640 px (shadcn's `sm:`), with the dismiss button last.

**DropdownMenu** (`dropdown-menu.tsx`). The overflow menu behind
`MoreHorizontal`, and the library's sort menu. Each item is a verb phrase with
its Lucide icon: "Move to…", "Move up", "Remove from plan" (`PlanPage.tsx`).
An item that opens more choices ends in an ellipsis.

**Skeleton** (`skeleton.tsx`). A `sand` block with `animate-pulse`, sized to
the real thing: 196 px recipe cards, 120 px aisle cards.

**Toaster** (`sonner.tsx`). Bottom-centre, white, `rounded-tab`, `shadow-nav`,
5 seconds, Lucide status icons. It is pinned to the light theme today
([#140](https://github.com/Milkstraw/Grocery-List/issues/140)).

### 9.2 Shared components (`src/components/`)

| Component         | What it is                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| `EmptyState`      | White card, 32 px muted icon, one `text-row` sentence in muted, optional action. See [States](#104-states) |
| `ErrorCode`       | "Error code E1402" in meta text under an error message. A tap copies `E1402 · 1.3.0` (#115)    |
| `OfflineBanner`   | A thin `sand` card: "Offline. Changes will sync when you're back." Rendered once by `AppShell` |
| `ServingsStepper` | A `card-sage` pill: "Servings", two 32 px white circles in 48 px targets, a bold tabular number |
| `Switch`          | 40 × 24, olive on and sand off, white knob, in a 48 px button with `role="switch"`             |
| `LogoMark`, `BasketMark` | The brand marks ([Brand](#3-brand))                                                      |
| `TopBar`, `NavPill` | The frame (`src/app/AppShell.tsx`, [Navigation](#101-navigation))                            |

### 9.3 Recurring shapes in features

| Shape            | Spec (§12)                                                                                    | Lives in                                         |
| ---------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Recipe card      | 196 px tall, `rounded-card`, 18 px padding, tinted; title 2 lines max; meta `ink/70`; 36 px arrow circle in the darker shade at bottom right; optional 64 px photo at bottom left | `cardClass`, `RecipeCardBody` in `src/features/recipes/LibraryBrowser.tsx` |
| Plan card        | 20 px radius, tinted, 6 px padding; 56 px photo at 18 px radius, or no square at all; title and meta; overflow menu. Photo and text are one link; the card does not drag | `RecipeCard` in `src/features/plans/PlanPage.tsx` |
| Day toggle       | The `Switch`. An off night is a dashed 20 px-radius outline with a `Moon` and its note        | `src/features/plans/PlanPage.tsx`                |
| Rearrange sheet  | Eight rows (seven nights plus Unscheduled), a 44 px label column, 48 px slots; the card in hand has a 2 px ink ring, and the slot under the pointer a 2 px olive ring; fits without scrolling | `src/features/plans/RearrangeSheet.tsx` |
| Aisle card       | `rounded-card`, aisle tint, 16 × 18 px padding, an uppercase 13 px label in `ink/60`, rows split by `ink/8` hairlines | `src/features/plans/ShoppingPage.tsx` |
| List row         | 52 px min height, 28 px checkbox, name, right-aligned quantity in 600 weight with tabular numerals. Checked: olive tick, name struck through in `muted`. Skipped: 50% opacity | `ItemRow` in `src/features/plans/ShoppingPage.tsx` |
| Quick-add        | A blush pill holding a transparent 16 px input and a 36 px white circle plus                  | `src/features/plans/ShoppingPage.tsx`            |
| Chip             | 44 px tall (`min-h-11`), 16 px sides, 22 px radius, white; selected or active is ink with white text. Inside the white filter sheet, unselected chips are `blush/60`. The chip row scrolls sideways under the heading | `Chip` in `src/features/recipes/LibraryBrowser.tsx` |
| Pill button with olive circle | 52 px ink pill and a 52 px olive circle with a white icon beside it               | `Button` variants                                |

---

## 10. Patterns

These are combinations of components that recur on more than one screen.

### 10.1 Navigation

- **Four top-level tabs** in the nav pill, in this order: Recipes, Plan,
  Shop, Settings. The order is `TAB_PATHS` in `src/app/motion.ts`, which also
  sets the direction of page transitions. Don't add a fifth tab. A new area
  lives inside one of the four.
- **The active tab** is an ink square with `aria-current="page"`. It lights
  on the tap, not after the transition.
- **Plan and Shop open this week directly.** Shop opens the active plan's
  list.
- **Top bar**: on a top-level screen, the basket mark on the left and one or
  two 44 px white circle actions on the right (search, add, overflow). On a
  pushed screen, a 44 px circle Back button replaces the mark. Back always
  goes back (`navigate(-1)`).
- **Pushed pages, not modals**, for anything with its own URL: recipe detail,
  edit, import, cook mode, item sources.

### 10.2 Sheets and dialogs

| Use a…   | When                                                                    | Example                                  |
| -------- | ----------------------------------------------------------------------- | ---------------------------------------- |
| Sheet    | Choosing, editing details, or anything with more than one option        | Item details, Move to day, Filters, Card color |
| Dialog   | A confirm that cannot be undone, or a tiny form that must interrupt     | Delete our version, Delete store, Finish shopping, Import this export, Rename store |
| Page     | It has its own URL, or it takes more than one screen of scrolling       | Edit recipe, Import                      |
| Toast    | Telling, not asking, with optional Undo or Open                         | "Removed Yellow onions", "List is ready" |

A sheet has a title and a one-line description. A dialog has a question for
a title, a description of the consequence, and two buttons.

### 10.3 Undo and confirm

- **Undo by default.** Check off, skip, delete an item, remove a recipe
  from the plan, archive a recipe: do it at once, then show a 5-second toast
  with **Undo** (§12).
- **Confirm only when it cannot be undone or reaches beyond this screen.**
  §12 names "Delete our version" and "Delete store". Later specs added
  "Finish shopping" (#133), "Import this export" (Settings) and the admin
  actions, each of which changes things in bulk. A new confirm needs the same
  justification in its spec.
- A destructive confirm's dismiss button is **"Keep it"**. A non-destructive
  one's is **"Cancel"**.

### 10.4 States

Every list screen implements all four (§12).

| State   | Do                                                                                       | Example                                                    |
| ------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Empty   | `EmptyState`: an icon, one or two sentences (what's missing, then what to do), one primary action | "No recipes yet. Add one from a link, pasted text or a PDF, or by hand." |
| Loading | Skeletons at the real size and count. Never a spinner over a blank page                  | Four 196 px skeleton cards in the library                  |
| Error   | An inline white card with `role="alert"`, one sentence and a **Retry** (`size="sm"`, `surface`). Toast for failures in the background | "The library could not be loaded." + Retry |
| Offline | The app-wide `OfflineBanner`. Check-offs still work optimistically and sync later        | "Offline. Changes will sync when you're back."             |

An unexpected error also shows its `ErrorCode` under the message (#115).

### 10.5 Forms

- Labels sit above fields, or the placeholder plus an `aria-label` for
  single-field forms like quick-add.
- Every field is 16 px ([Typography](#53-rules)).
- Validate on submit and mark the field with `aria-invalid`, which draws the
  danger ring. Put the message under the field in plain words.
- The submit button names the result ("Save", "Add", "Import"), not
  "Submit". While pending it says what it's doing with an ellipsis
  ("Deleting…") and is disabled.

### 10.6 Page header

```tsx
<div className="my-5 flex flex-col gap-2">
  <p className="text-eyebrow text-muted">Shopping · {weekRangeLabel(week)}</p>
  <h1 className="text-heading">
    {count} {count === 1 ? 'thing' : 'things'} <b className="font-bold">to buy</b>
  </h1>
</div>
```

An eyebrow for context (section, date, count), then the heading with its
bold phrase. Plurals are spelled out per count; never write "item(s)".

---

## 11. Motion

Screens assemble rather than appear, and leave in the direction you are
going. The full decision record is
[`docs/design/motion.md`](design/motion.md). The prototype is
[`docs/design/motion-prototype.html`](design/motion-prototype.html).

### 11.1 Page transitions

| Token                  | Value                               | Controls                                   |
| ---------------------- | ----------------------------------- | ------------------------------------------ |
| `--motion-enter-dist`  | 28 px                               | How far below its place an item starts     |
| `--motion-enter-dur` | 500 ms | One item's rise; mirrors `ENTER.duration` in `motion.ts` |
| `ENTER.stagger`        | 40 ms, capped at 8 steps            | Gap between items (`src/app/motion.ts`)    |
| `--motion-enter-ease`  | `cubic-bezier(0.16, 1, 0.3, 1)`     | Fast out, long settle                      |
| `--motion-exit-dist`   | 60 vw                               | How far sideways before an item is gone    |
| `--motion-exit-dur` | 250 ms | One item's departure; mirrors `EXIT.duration` in `motion.ts` |
| `EXIT.stagger`         | 24 ms, capped at 5 steps            | Gap between items (`src/app/motion.ts`)    |
| `--motion-exit-ease`   | `cubic-bezier(0.32, 0, 0.67, 0)`    | Slow start, accelerating away              |

- **Direction:** moving right along the tab order, or pushing a page, sends
  the old screen left. Back sends it right.
- **What moves:** direct children of the screen, or children of anything
  marked `data-motion-group` (a grid, a list). `PageTransition.tsx` marks
  them. Add `data-motion-group` to a list whose items should arrive one by
  one.
- **What never moves:** the nav pill, the page gradient, the banners, and
  anything inside a sheet or dialog. Radix animates those.
- A leaving screen takes no taps (`pointer-events: none`).

### 11.2 Everything else

| Motion                  | Duration | How                                                  |
| ----------------------- | -------- | ---------------------------------------------------- |
| Sheet in and out        | 200 ms   | Slide plus fade, `tw-animate-css`                    |
| Overlay fade            | 100 ms   | `tw-animate-css`                                     |
| Color and state changes | ~150 ms  | `transition-colors` (Tailwind default)               |
| Switch knob             | ~150 ms  | `transition-[left]`                                  |
| Toast                   | 5 s on screen | Sonner                                          |
| Skeleton                | —        | `animate-pulse`                                      |

### 11.3 Rules

- **Animate `transform` and `opacity` only.** No `will-change`, no layout
  properties: a 30-row list on a phone must not drop frames.
- **Reduced motion is respected.** With `prefers-reduced-motion: reduce`,
  items fade in over 160 ms in place, nothing travels, and routes commit at
  once.
- **Motion never carries meaning on its own.** State is always also visible
  at rest.
- **Retune by token.** To change the feel, edit the values above, not
  individual animations. **The durations live in two places.**
  `ENTER.duration` and `EXIT.duration` in `src/app/motion.ts` are the
  authority, and `PageTransition` uses them to decide how long to hold a
  leaving screen. `--motion-enter-dur` and `--motion-exit-dur` repeat them
  for the keyframes. Change both or neither, or the route commits before the
  exit finishes.

---

## 12. Accessibility

Basketful has two users and one of them is usually holding a basket. The
target is **WCAG 2.2 AA**. Where the app falls short today, the gap is named
and tracked.

| Area          | Rule                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Contrast      | Body text 4.5:1, controls and icons 3:1, in both themes ([Contrast](#44-contrast)). Light-mode gaps are tracked in [#139](https://github.com/Milkstraw/Grocery-List/issues/139) |
| Targets       | 48 × 48 px for every store control ([Touch](#64-touch))                                                                               |
| Zoom | Fields are 16 px so iOS never auto-zooms (#78). The type tokens are in `rem`, so browser text-size settings scale them. iOS Dynamic Type does not: Safari keeps a 16 px root unless the page opts in (`font: -apple-system-body`). _Proposed:_ opt in |
| Names         | Every icon-only control has an `aria-label` naming the action in sentence case: "Add recipe", "Fewer servings", "Exit cook mode"       |
| Decoration    | Icons beside text are `aria-hidden`                                                                                                   |
| Landmarks     | `<main>` for content, `<nav aria-label="Main">` for the pill, one `<h1>` per screen                                                   |
| Current place | The active tab carries `aria-current="page"`                                                                                          |
| Live regions  | Inline errors are `role="alert"`, the offline banner is `role="status"`, and changing numbers (stepper, "Copied") are `aria-live="polite"` |
| Controls      | Real elements: `<button type="button">`, `<a>` via `Link`; the switch is `role="switch"` with `aria-checked`. Never a clickable `<div>` |
| Focus         | Visible on keyboard focus (`focus-visible`), never removed. A sheet or dialog focuses its own content when it opens, not its first field, so iOS doesn't raise the keyboard uninvited (#97, `focusContentOnOpen` in `openFocus.ts`). A sheet whose only job is typing opts back in with `autoFocus`. Radix keeps focus inside and returns it on close |
| Validation    | `aria-invalid` on the field plus a message in words. Color is never the only signal                                                   |
| State         | A checked row is ticked, struck through and dimmed: three cues, not one                                                               |
| Motion        | `prefers-reduced-motion` honoured ([Motion](#113-rules))                                                                              |

**How to check:** `npm test` covers contrast and dark mode. Check new screens
with VoiceOver on an iPhone (rotor through headings and buttons) and with the
keyboard on desktop (Tab reaches everything, Escape closes sheets).

---

## 13. Voice and copy

Basketful talks like the other person in the kitchen: short, plain,
specific. Every rule here comes from strings the app already ships, with
their file. Rules marked _Proposed_ have no precedent yet.

### 13.1 Voice

| We are            | We are not                  | Example                                                         |
| ----------------- | --------------------------- | --------------------------------------------------------------- |
| Plain             | Technical                   | "This recipe is not in your library." (`RecipeDetailPage.tsx`)  |
| Specific          | Vague                       | "Could not add that tag. Try again." (`RecipeForm.tsx`)         |
| Warm              | Cute                        | "Something for **any weeknight**" (`LibraryBrowser.tsx`)        |
| Brief             | Chatty                      | "List is ready" (`PlanPage.tsx`)                                |
| Calm              | Alarmed                     | "Offline. Changes will sync when you're back." (`OfflineBanner.tsx`) |

- **Address the reader as "you"**: "Your changes to Tacos are removed and the
  original is shown again." (`RecipeDetailPage.tsx`).
- **The app says "we" only when it asks** for something during setup:
  "What should we **call you?**" (`AuthGate.tsx`).
- **Never blame the person.** "Could not read that file.", not "You uploaded
  an invalid file."
- **Never mention the machinery**: no "server", "database", "sync failed",
  "null", "request" or "error 500". The error code (#115) is the only
  technical thing a person sees, and it is small and optional to read.
- **No exclamation marks, no emoji, no "Oops".**

### 13.2 Mechanics

| Rule | Example | Where |
| ---- | ------- | ----- |
| **Sentence case** everywhere: headings, buttons, sheet titles, menu items, labels | "Rearrange the week", "Go to the plan", "Clear filters" | `RearrangeSheet.tsx`, `ShoppingPage.tsx`, `LibraryBrowser.tsx` |
| **Feature names** are capitalised as they appear on screen | "Cook mode", "Unscheduled", "What's new", "Everything's cooked" | `RecipeDetailPage.tsx`, `PlanPage.tsx`, `WhatsNewSheet.tsx` |
| **US English** | "color", "favorites" | `RecipeDetailPage.tsx` "Card color" |
| **Numbers as digits**, plurals spelled per count | "1 dinner planned", "3 dinners planned" | `PlanPage.tsx` |
| **Fractions as glyphs** in quantities | "1 ¼ quarts", "½ tsp" | `src/lib/units.ts` |
| **Ranges with a spaced en dash** | "Sep 14 – 20", "Sep 28 – Oct 4" | `weekRangeLabel` in `src/features/plans/weeks.ts` |
| **Middle dot** separates facts on one line | "Shopping · Sep 14 – 20", "E1402 · 1.3.0" | `ShoppingPage.tsx`, `ErrorCode.tsx` |
| **The ellipsis character** (…), never three dots | "Deleting…", "Searching…", "Add something to Winco…" | `RecipeDetailPage.tsx`, `LibraryBrowser.tsx`, `ShoppingPage.tsx` |
| **Curly apostrophes** (’, `&rsquo;` in JSX) | "What’s new", "you’re back" | `WhatsNewSheet.tsx`, `OfflineBanner.tsx` |
| **Dates** in `en-US` short form; plan day labels uppercase | "Sep 14", "SUN" | `weeks.ts` |
| **Serial comma** in lists of three or more (_Proposed_; both forms ship today) | "Quantity, category, and store" | `ShoppingPage.tsx` |

A few strings still use a straight apostrophe (`&apos;` or `'`). Change them
when you touch the file.

### 13.3 Patterns

**Errors (toast)**: _Could not_ + verb + object, then what to do, as two
sentences with full stops. 30+ strings follow this.

- "Could not save. Try again." (`PlanPage.tsx`)
- "Could not add that recipe. Try again." (`AddRecipePage.tsx`)
- When retrying is not the fix, say what is: "Could not undo. Add it again."
  (`PlanPage.tsx`), "Could not turn on notifications. Try again in Settings."
  (`NotificationsCard.tsx`).
- When nothing changed, say so: "Could not import. Nothing was changed."
  (`ExportSection.tsx`).
- Not "Couldn't", not "Failed to", not "Something went wrong".

**Errors (in place of content)**: _The thing could not be loaded._ plus a
Retry button. "The library could not be loaded." (`LibraryBrowser.tsx`),
"This recipe could not be loaded." (`CookModePage.tsx`).

**Success toasts**: a short fact in the past tense or a state, **no full
stop**. "Copied last week", "Name saved", "Recipe archived", "List is ready",
"Saved Chicken tikka" (`PlanPage.tsx`, `DisplayNameSection.tsx`,
`RecipeDetailPage.tsx`, `NewRecipePage.tsx`).

**Undo toasts**: _Removed_ + the thing's own name, action **Undo**.
"Removed Yellow onions" (`ShoppingPage.tsx`), "Removed Tacos"
(`PlanPage.tsx`).

**Partial success**: say what worked, then what didn't and what happens
next. "Saved Tacos without its image. You can retry later."
(`ImportRecipePage.tsx`).

**Empty states**: what's missing, then what to do, as one or two sentences.

- "No recipes yet. Add one from a link, pasted text or a PDF, or by hand."
  (`LibraryBrowser.tsx`)
- "Nothing to buy yet. Generate a list from the plan." (`ShoppingPage.tsx`)
- "No recipes match." + **Clear filters** (`LibraryBrowser.tsx`)

**Confirm dialogs**: the title is the question with its object, the body is
the consequence in plain words, and the buttons name the outcomes.

- "Delete our version?" / "Your changes to Tacos are removed and the original
  is shown again. Plans that use this version switch to the original." /
  **Keep it**, **Delete** (`RecipeDetailPage.tsx`)
- "Finish shopping?" / "Items not checked or skipped can move to next week's
  list, at the same store." / **Just finish**, **Move to next week**
  (`FinishShoppingDialog.tsx`)
- Never "OK" or "Yes".

**Sheet titles and descriptions**: the title names the thing or asks the
question. The description is one line: a fragment without a full stop
("Quantity, category, and store") or a sentence with one ("Next time it goes
there by itself.") (`ShoppingPage.tsx`).

**Buttons**: a verb, or a verb and object, as short as it stays clear. "Add",
"Retry", "Go to the plan", "Browse Basketful recipes". While pending, the
verb ends in -ing plus an ellipsis: "Deleting…".

**Icon labels** (`aria-label`): the action in sentence case. "Add recipe",
"Previous week", "Open the original page". For per-item actions, include the
item: "Recipes using Yellow onions" (`ShoppingPage.tsx`).

**Headings**: describe the state of the world, not the screen's name. "3
dinners **planned**", "12 things **to buy**", "Something for **any
weeknight**".

### 13.4 Words

| Use                | Not                                     | Why                                            |
| ------------------ | --------------------------------------- | ---------------------------------------------- |
| recipe             | dish, meal (for the saved thing)        | The library holds recipes; the plan holds meals |
| plan, this week, next week | schedule, calendar              | Matches the tab                                |
| list, shopping list| cart, basket (for the list)             | The basket is the brand, the list is the thing |
| our version, the original | variant, fork, copy              | How the household thinks about edits           |
| archive            | delete (for recipes)                    | Archived recipes come back                     |
| store              | shop (the noun)                         | "Shop" is the tab, a verb                      |
| check off, skip    | complete, dismiss                       | What you do in a store: "Skip · already have it" |

### 13.5 Release notes

Covered in `CLAUDE.md` § Release notes and `src/features/releases/notes.ts`.
In short: one sentence per change, written for the household, ending in a
full stop, under `new` or `fixed`. "The shopping list no longer loses items
offline." Never a task id or a function name.

---

## 14. Code style

Most of this is enforced by tools. The rest is the way the code already
works, written down so the next file looks like the last one.

### 14.1 What the tools enforce

| Tool                      | Settings                                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Prettier (`.prettierrc`)  | Single quotes, 100-column lines; otherwise defaults (semicolons, 2 spaces, trailing commas). `npm run format` |
| ESLint (`eslint.config.js`) | `@eslint/js` and `typescript-eslint` recommended, `react-hooks` recommended, `react-refresh/only-export-components` |
| TypeScript (`tsconfig.json`) | `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`, `@/*` → `src/*` |

`npm run lint && npm run typecheck && npm test` must pass before every push.
Don't disable a rule inline without a comment saying why.

### 14.2 Files and names

| Kind                          | Name                                       | Example                                   |
| ----------------------------- | ------------------------------------------ | ----------------------------------------- |
| Screen                        | `PascalCase` + `Page`                      | `PlanPage.tsx`, `ItemSourcesPage.tsx`     |
| Sheet / dialog                | `PascalCase` + `Sheet` / `Dialog`          | `AddToWeekSheet.tsx`, `FinishShoppingDialog.tsx` |
| Settings block                | `PascalCase` + `Section`                   | `StoresSection.tsx`                       |
| Other component               | `PascalCase`                               | `ServingsStepper.tsx`                     |
| Pure logic                    | `camelCase`, the noun it's about           | `weeks.ts`, `shop.ts`, `versionDiff.ts`   |
| Data hooks and queries        | `camelCase` + `Api`                        | `shopApi.ts`, `detailApi.ts`              |
| Unit test                     | beside its source, `.test.ts(x)`           | `weeks.test.ts`                           |
| End-to-end test               | `e2e/kebab-case.spec.ts`                   | `e2e/finish-and-cooked.spec.ts`           |
| Module constant               | `SCREAMING_SNAKE`                          | `TAB_PATHS`, `SYNC_DOWN_POLL_MS = 20_000` |
| Function, variable, hook      | `camelCase`; hooks start with `use`        | `useTabTargets`, `weekRangeLabel`         |
| Type, component               | `PascalCase`                               | `ShopItem`, `ThemePreference`             |

Where a file goes is `PLAN.md` §9. A feature's components, logic and data
hooks live together under `src/features/<feature>/`. Shared UI goes in
`src/components/` and shared pure logic in `src/lib/`.

### 14.3 TypeScript

- **No `any`.** Use `unknown` and narrow it. Type guards are named
  `isThing` (`isNetworkError`, `isDateString`).
- **Types are imported as types**: `import { type ShopItem } from './shop'`
  or `import type { Json } from '@/types/database'`. `verbatimModuleSyntax`
  requires it.
- **Union literals over enums**: `type ThemePreference = 'system' | 'light' | 'dark'`.
- **`as const` for fixed tuples and lists** (`TINTS`, query keys).
- **Non-null `!` only where an index or lookup is already guaranteed**, with
  the reason in a comment or obvious from the line.
- **`src/types/database.ts` is generated.** Never edit it by hand
  (`npm run db:types`).
- **Dates are `YYYY-MM-DD` strings** end to end. Build a `Date` from the parts,
  never with `toISOString()` (`src/features/plans/weeks.ts`, PLAN §6).

### 14.4 React

- **Function components, named exports**: `export function EmptyState(...)`.
  The only default export is a lazily loaded route (`TokensPage`).
- **Props are typed inline** for small components and as a named type when
  shared. Primitives take `React.ComponentProps<'button'>` and spread the
  rest.
- **Server state is TanStack Query**, in the feature's `*Api.ts`. Query keys
  are functions returning `as const` tuples
  (`itemsKey = (planId) => ['plans', 'items', planId] as const`). Components
  should not call Supabase directly. Four auth and settings components still
  do; move the call into an `*Api.ts` when you touch one.
- **Multi-table writes are RPCs** (`CLAUDE.md`). One `supabase.rpc(...)`
  call, never a client-side chain of inserts.
- **Optimistic where the store needs speed** (check-offs), with rollback on
  error.
- **Errors go through one seam**: `reportError(error, { action })` from
  `src/lib/report.ts`, then a toast for the person. Screens wrap the two in a
  local `fail(...)` helper:

  ```ts
  const fail = (action: string, message: string) => (error: Error) => {
    reportError(error, { action });
    toast.error(message);
  };
  ```

- **Pure logic stays pure.** `src/lib/**` (except `supabase.ts` and the
  browser helpers), `src/features/tagging/**` and
  `netlify/functions/lib/extract/**` take plain data and return plain data,
  and each has Vitest tests.
- **Effects are the last resort.** Derive from props and state while
  rendering. Use an effect only to sync with something outside React (a
  realtime channel, the wake lock).

### 14.5 Styling (Tailwind and tokens)

- **Tokens, not values.** `bg-surface text-ink rounded-card text-heading`.
  Never a hex in a component. An arbitrary value (`h-[196px]`) is for a true
  one-off measurement from §12, not for a color, a font size or a radius that
  has a token ([#140](https://github.com/Milkstraw/Grocery-List/issues/140)).
- **Merge classes with `cn`** (the `cn` package, re-exported from
  `@/lib/utils`) whenever a `className` prop or a condition is involved.
- **Variants with `cva`** in primitives (`buttonVariants`, `badgeVariants`).
  Feature code picks a variant; it doesn't restyle the primitive with
  overrides.
- **State through attributes**: style `aria-*` and `data-*` states with
  Tailwind's variants (`aria-[current=page]:bg-ink`, `data-checked:bg-olive`,
  `aria-invalid:ring-danger/40`) rather than parallel class logic.
- **Phone first.** Unprefixed classes are the phone, and `md:` adds desktop.
  Feature code uses no other breakpoint. The generated dialog and sheet
  primitives keep shadcn's `sm:` (640 px) for their own layout. Leave those
  alone.
- **Global CSS** in `src/index.css` is for tokens, base element styles and
  the page-transition keyframes. Components don't get their own CSS files.
- **Order** within a class string is Prettier's default (no plugin). Keep
  related utilities together: layout, box, type, color, state.

### 14.6 Comments

- **Explain why, not what.** Cite the spec or issue that decided it:
  `// Spec 12: 40 x 24 switch, olive on, sand off, inside a 48 px tap target.`,
  `// #78: the text size of every field a thumb types into.`
- **A file opens with what it is for** in one or two lines when its name
  isn't enough.
- **JSDoc on exported functions** when the contract isn't obvious from the
  types (`/** "Sep 14 – 20", or "Sep 28 – Oct 4" across a month. */`).
- **`ponytail:` marks a deliberate shortcut** and names its ceiling and the
  upgrade path:
  `// ponytail: a fixed interval, only while degraded. If rejoining turns out to be unreliable…`
- No commented-out code, and no TODO without an issue number.

### 14.7 Tests

- **Vitest** for units and components (`@testing-library/react`), beside the
  source. **Playwright** (`e2e/`, an iPhone 13 in WebKit) for phone flows.
- **Test names are sentences** about behaviour:
  `test('addDays crosses months and years on local dates', …)`.
- **Real data shapes and real edge cases**: DST, month boundaries, late
  evening in UTC−7 (`weeks.test.ts`).
- **A broken phone flow gets an `e2e/` test** that fails on the bug, in the
  same branch as the fix (`CLAUDE.md`).
- Never skip, disable or quarantine a failing test.

---

## 15. Writing for the repo

The repo is read by people and by agents who weren't in the conversation.
Write so they don't need to have been.

| What              | Rule                                                                                                                  | Source                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Commit subject | `#<issue>: ` + imperative, under 70 characters, one logical change per commit. By habit the word after the colon is lowercase unless it is a feature name; that part is not in `CLAUDE.md` | `CLAUDE.md` § Commit style |
| Commit body       | Why, not what the diff already shows. Name a new dependency and the reason for it                                     | `CLAUDE.md`                               |
| Issue             | From the bug or feature form: the problem, the proposal, Given/When/Then criteria, non-goals, open questions          | `.github/ISSUE_TEMPLATE/`                 |
| Spec file         | `docs/specs/<issue#>-<slug>.md` from `TEMPLATE.md`, for anything bigger than one area                                  | `docs/specs/README.md`                    |
| Pull request      | The template: `Closes #n`, the spec, the release, each criterion with its test, deploy-preview steps a phone can follow | `.github/pull_request_template.md`        |
| Release note      | One household-facing sentence per change ([Release notes](#135-release-notes))                                       | `CLAUDE.md` § Release notes               |
| Docs              | Plain sentences. Name files with backticked paths and link them. Prefer a table to a long list of parallel facts      | this file                                 |

Examples of good commit subjects from `main`:

- `#77: servings start at the recipe's yield, and match the plan`
- `#121: let the amount box take 1/2 and 1.5`
- `#120: Paste text and Upload a PDF get their own pages` (feature names keep their capitals)
