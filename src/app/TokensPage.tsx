// Dev-only swatch page for PLAN.md section 12. Hex values are read back from the
// CSS variables so this page cannot drift from index.css.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ComponentsGallery } from './ComponentsGallery';
import { itemDelay, type Direction, type Phase } from './motion';

const colors = [
  'bg-top',
  'bg-bottom',
  'surface',
  'ink',
  'muted',
  'olive',
  'olive-ink',
  'sand',
  'blush',
  'warn',
  'warn-line',
  'danger',
];
const cards = ['lavender', 'yellow', 'sage', 'blush', 'lilac', 'coral'];
const aisles = [
  'produce',
  'meat',
  'dairy',
  'bakery',
  'deli',
  'frozen',
  'pantry',
  'canned',
  'spices',
  'beverages',
  'household',
  'other',
];
const typeSteps = [
  ['text-eyebrow text-muted', 'Eyebrow 13 / 500'],
  ['text-heading', 'Page heading 30 / 400'],
  ['text-card-title', 'Card title 17 / 600'],
  ['text-body', 'Body 15'],
  ['text-row', 'Row 17'],
  ['text-meta', 'Meta 12'],
  ['text-label uppercase', 'Section label 13 / 600'],
  ['text-button', 'Button 15 / 600'],
  ['text-cook', 'Cook mode step 22'],
] as const;
const radii = ['card', 'pill', 'chip', 'tab', 'thumb'];
const motionTokens = [
  'enter-dist',
  'enter-dur',
  'enter-ease',
  'exit-dist',
  'exit-dur',
  'exit-ease',
];

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function Swatch({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className="size-12 rounded-thumb shadow-hairline"
        style={{ background: `var(--color-${name})` }}
      />
      <div className="text-meta">
        <div className="font-semibold">{name}</div>
        <div className="text-muted">{cssVar(`--color-${name}`)}</div>
      </div>
    </div>
  );
}

// P4-01: the page transition on five stand-in blocks, so the tokens above can
// be retuned and watched without walking the app.
function MotionDemo() {
  const [run, setRun] = useState({ n: 0, phase: 'in' as Phase, dir: -1 as Direction });
  const play = (phase: Phase, dir: Direction) => setRun((r) => ({ n: r.n + 1, phase, dir }));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => play('in', -1)}>
          Rise
        </Button>
        <Button size="sm" variant="surface" onClick={() => play('out', -1)}>
          Leave left
        </Button>
        <Button size="sm" variant="surface" onClick={() => play('out', 1)}>
          Leave right
        </Button>
      </div>
      <div className="overflow-hidden rounded-card bg-surface p-4">
        <div
          key={run.n}
          data-page-phase={run.phase}
          style={{ '--motion-dir': run.dir } as CSSProperties}
          className="flex flex-col gap-2"
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              data-motion-item
              style={{ '--motion-delay': `${itemDelay(i, run.phase)}ms` } as CSSProperties}
              className="rounded-thumb bg-sand p-3 text-meta tabular-nums"
            >
              item {i} · {itemDelay(i, run.phase)}ms
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-label text-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}

export default function TokensPage() {
  return (
    <main className="mx-auto max-w-[720px] px-6 py-8">
      <p className="text-eyebrow text-muted">Design tokens</p>
      <h1 className="mb-8 text-heading">
        Basketful <b className="font-bold">section 12</b>
      </h1>

      <Section title="Colors">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {colors.map((c) => (
            <Swatch key={c} name={c} />
          ))}
        </div>
      </Section>

      <Section title="Recipe card tints">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {cards.map((c) => (
            <div
              key={c}
              className="relative h-[196px] rounded-card p-[18px]"
              style={{ background: `var(--color-card-${c})` }}
            >
              <div className="text-card-title">{c}</div>
              <div className="text-meta opacity-70">{cssVar(`--color-card-${c}`)}</div>
              <div
                className="absolute right-[18px] bottom-[18px] size-9 rounded-full"
                style={{ background: `var(--color-card-${c}-circle)` }}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Aisle tints">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {aisles.map((a) => (
            <Swatch key={a} name={`aisle-${a}`} />
          ))}
        </div>
      </Section>

      <Section title="Type">
        {typeSteps.map(([cls, label]) => (
          <p key={label} className={`${cls} mb-2`}>
            {label} <span className="tabular-nums">1 ½ 2 ¾</span>
          </p>
        ))}
      </Section>

      <Section title="Radii and shadows">
        <div className="flex flex-wrap gap-3">
          {radii.map((r) => (
            <div
              key={r}
              className="flex size-20 items-end bg-surface p-2 text-meta"
              style={{ borderRadius: `var(--radius-${r})` }}
            >
              {r}
            </div>
          ))}
          <div className="flex size-20 items-end rounded-card bg-surface p-2 text-meta shadow-nav">
            nav
          </div>
          <div className="flex size-20 items-end rounded-full bg-surface p-2 text-meta shadow-hairline">
            hairline
          </div>
        </div>
      </Section>

      <Section title="Motion">
        <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-meta">
          {motionTokens.map((name) => (
            <div key={name} className="contents">
              <dt className="font-semibold">motion-{name}</dt>
              <dd className="text-muted">{cssVar(`--motion-${name}`)}</dd>
            </div>
          ))}
        </dl>
        <MotionDemo />
      </Section>

      <Section title="Components">
        <ComponentsGallery />
      </Section>
    </main>
  );
}
