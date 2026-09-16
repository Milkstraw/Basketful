// P3-10 / spec 4.5 "Rearrange the week": the plan screen's cards do not drag,
// they open the recipe. Rearranging happens here instead, in one sheet where
// every night is a slot and the whole card is the thing you grab. A card
// dropped on a night that already has its meal trades places with it; a card
// dropped on a night that is off turns the night on. Dragging is not the only
// way through: tap a card to pick it up, then tap a night to put it there.
import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { Moon } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { tint } from '@/features/recipes/tints';
import { cn } from '@/lib/utils';
import { cardVersion, resolveDrop, type PlanDayRow, type PlanDrop, type PlanRecipe } from './plan';
import { dayLabel } from './weeks';

const slotId = (day: number | null) => `slot:${day ?? 'u'}`;
const slotDay = (id: string) => (id === 'slot:u' ? null : Number(id.slice(5)));

const title = (recipe: PlanRecipe) => cardVersion(recipe)?.title ?? 'Recipe';

function CardFace({
  recipe,
  thumb,
  className,
}: {
  recipe: PlanRecipe;
  thumb?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'flex min-h-12 w-full items-center gap-2 overflow-hidden rounded-[18px] py-1 pr-3 pl-1',
        thumb ? 'pl-1' : 'pl-3',
        tint(recipe.recipe.tint).card,
        className,
      )}
    >
      {thumb && (
        <img src={thumb} alt="" draggable={false} className="size-10 rounded-[14px] object-cover" />
      )}
      <span className="min-w-0 truncate text-[14px] leading-tight font-semibold">
        {title(recipe)}
      </span>
    </span>
  );
}

/** A card in the sheet: drag it, or tap to pick it up and tap again to drop. */
function Card({
  recipe,
  thumb,
  picked,
  onClick,
}: {
  recipe: PlanRecipe;
  thumb?: string;
  picked: boolean;
  onClick: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: recipe.id });
  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      // dnd-kit's attributes carry their own aria-pressed for the drag; here
      // the pressed card is the one in hand, dragged or tapped, so it wins.
      aria-pressed={picked}
      onClick={onClick}
      // touch-action: none, or iOS Safari scrolls instead of dragging (4.5).
      className={cn(
        'w-full touch-none text-left select-none',
        'rounded-[18px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        isDragging && 'opacity-30',
      )}
    >
      <CardFace recipe={recipe} thumb={thumb} className={picked ? 'ring-2 ring-ink' : undefined} />
    </button>
  );
}

/** One night, or the Unscheduled tray: takes drops, and taps once a card is picked up. */
function Slot({
  day,
  label,
  note,
  off,
  cards,
  empty,
  thumbs,
  picked,
  onPickCard,
  onPlace,
}: {
  day: number | null;
  label: string;
  note?: string | null;
  off?: boolean;
  cards: PlanRecipe[];
  /** What the slot says when it holds nothing. */
  empty: string;
  thumbs: Map<string, string | null> | undefined;
  picked: string | null;
  onPickCard: (recipe: PlanRecipe) => void;
  onPlace: (day: number | null) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: slotId(day) });
  const holdsPicked = cards.some((c) => c.id === picked);
  // A row with a card lets the card's own button take the tap: a button inside
  // a button is not a button. An empty row is the button itself.
  const Tag = !cards.length && picked ? 'button' : 'div';
  return (
    <div
      ref={setNodeRef}
      // min-w-0: a flex item defaults to its content's width, so a long title
      // would push the slot past the sheet instead of ellipsing inside it.
      className={cn('min-w-0 grow rounded-[18px]', isOver && !holdsPicked && 'ring-2 ring-olive')}
    >
      <Tag
        {...(Tag === 'button'
          ? {
              type: 'button' as const,
              onClick: () => onPlace(day),
              'aria-label': `Put it on ${label}${off ? ', turning the night on' : ''}`,
            }
          : {})}
        className="flex w-full flex-col gap-1"
      >
        {cards.length ? (
          cards.map((c) => (
            <Card
              key={c.id}
              recipe={c}
              thumb={(c.recipe.image_path && thumbs?.get(c.recipe.image_path)) || undefined}
              picked={c.id === picked}
              onClick={() => onPickCard(c)}
            />
          ))
        ) : (
          <span
            className={cn(
              'flex min-h-12 items-center gap-2 rounded-[18px] px-3 text-left text-[13px] text-muted',
              off ? 'border-[1.5px] border-dashed border-sand' : 'bg-bg-top',
            )}
          >
            {off && <Moon className="size-4 shrink-0" />}
            {off ? note || 'No meal' : empty}
          </span>
        )}
      </Tag>
    </div>
  );
}

export function RearrangeSheet({
  open,
  onOpenChange,
  week,
  rows,
  thumbs,
  onDrop,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  week: string;
  rows: { days: PlanDayRow[]; unscheduled: PlanRecipe[] };
  thumbs: Map<string, string | null> | undefined;
  onDrop: (drop: PlanDrop) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // A touch drag starts after a 200 ms hold, so a tap still picks a card up.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const all = [...rows.days.flatMap((d) => d.recipes), ...rows.unscheduled];
  const card = (id: string | null) => all.find((r) => r.id === id);
  const thumbOf = (recipe: PlanRecipe | undefined) =>
    (recipe?.recipe.image_path && thumbs?.get(recipe.recipe.image_path)) || undefined;

  const place = (id: string, day: number | null) => {
    setPicked(null);
    onDrop(resolveDrop(rows, id, day));
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    const id = String(over?.id ?? '');
    if (id.startsWith('slot:')) place(String(active.id), slotDay(id));
  };

  // Tapping a card picks it up, taps it again to put it down, or, with another
  // card already in hand, takes that card's place.
  const onPickCard = (recipe: PlanRecipe) => {
    if (picked && picked !== recipe.id) return place(picked, recipe.day);
    setPicked(picked === recipe.id ? null : recipe.id);
  };

  const pickedCard = card(picked);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setPicked(null);
        onOpenChange(next);
      }}
    >
      <SheetContent className="max-h-[92dvh] overflow-y-auto">
        <SheetHeader className="p-0">
          <SheetTitle>Rearrange the week</SheetTitle>
          <SheetDescription>
            Drag a meal to another night, or tap it and then tap the night. Two meals trade places;
            a night that is off turns on.
          </SheetDescription>
        </SheetHeader>
        {/* dnd-kit keeps its own live region, so this one says which it is. */}
        <p role="status" aria-label="Meal in hand" className="min-h-5 text-[13px] text-muted">
          {pickedCard ? `${title(pickedCard)} in hand. Tap the night it moves to.` : ''}
        </p>

        <DndContext
          sensors={sensors}
          onDragStart={({ active }) => setDragging(String(active.id))}
          onDragCancel={() => setDragging(null)}
          onDragEnd={onDragEnd}
        >
          <ol className="flex flex-col gap-1.5" aria-label="Nights">
            {rows.days.map((d) => {
              const { weekday, date } = dayLabel(week, d.day);
              const label = `${weekday} ${date}`;
              return (
                <li key={d.day} aria-label={label} className="flex items-center gap-2">
                  <span className="w-11 shrink-0 text-[12px] leading-tight font-semibold text-muted">
                    {weekday} {date}
                  </span>
                  <Slot
                    day={d.day}
                    label={label}
                    note={d.note}
                    off={!d.has_meal}
                    cards={d.recipes}
                    empty="Free"
                    thumbs={thumbs}
                    picked={picked}
                    onPickCard={onPickCard}
                    onPlace={(day) => picked && place(picked, day)}
                  />
                </li>
              );
            })}
          </ol>

          <section className="flex flex-col gap-1.5" aria-label="Unscheduled">
            <h3 className="text-[12px] font-semibold tracking-[0.6px] text-muted uppercase">
              Unscheduled
            </h3>
            <Slot
              day={null}
              label="Unscheduled"
              cards={rows.unscheduled}
              empty="Nothing waiting"
              thumbs={thumbs}
              picked={picked}
              onPickCard={onPickCard}
              onPlace={(day) => picked && place(picked, day)}
            />
          </section>

          <DragOverlay>
            {dragging && card(dragging) ? (
              <CardFace
                recipe={card(dragging)!}
                thumb={thumbOf(card(dragging))}
                className="shadow-nav"
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      </SheetContent>
    </Sheet>
  );
}
