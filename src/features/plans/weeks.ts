// Plan week dates (spec 4.5, 6 "Dates"). Pure. Dates are local `YYYY-MM-DD`
// strings end to end; a Date is only built from their parts, never parsed
// from or printed with toISOString.
import { weekStart } from '@/lib/servings';

const pad = (n: number) => String(n).padStart(2, '0');

function toDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(date: string, days: number): string {
  const d = toDate(date);
  return localDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

export function isDateString(value: string | undefined): value is string {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && localDate(toDate(value)) === value;
}

/** "SUN" and "14" for a plan day (the day's offset from week start). */
export function dayLabel(start: string, day: number): { weekday: string; date: string } {
  const d = toDate(addDays(start, day));
  return {
    weekday: d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
    date: String(d.getDate()),
  };
}

/** "Sep 14 – 20", or "Sep 28 – Oct 4" across a month. */
export function weekRangeLabel(start: string): string {
  const a = toDate(start);
  const b = toDate(addDays(start, 6));
  const month = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  return a.getMonth() === b.getMonth()
    ? `${month(a)} ${a.getDate()} – ${b.getDate()}`
    : `${month(a)} ${a.getDate()} – ${month(b)} ${b.getDate()}`;
}

/** "This week", "Next week", "Last week", or the range for anything further out. */
export function weekName(start: string, today: Date, weekStartDow: number): string {
  const current = weekStart(today, weekStartDow);
  if (start === current) return 'This week';
  if (start === addDays(current, 7)) return 'Next week';
  if (start === addDays(current, -7)) return 'Last week';
  return `Week of ${weekRangeLabel(start)}`;
}

/**
 * The active plan's week (spec 4.5): this week unless its plan is done, then
 * next week. `thisWeekStatus` is null when this week has no plan yet.
 */
export function activeWeekStart(
  today: Date,
  weekStartDow: number,
  thisWeekStatus: string | null,
): string {
  const current = weekStart(today, weekStartDow);
  return thisWeekStatus === 'done' ? addDays(current, 7) : current;
}

/** A week's plan as the Shop tab needs to see it. Null status: no plan yet. */
export interface WeekListState {
  status: string | null;
  hasList: boolean;
}

/**
 * The week the Shop tab opens. `activeWeekStart` plus one rule: a list built
 * for next week while this week has none is the list you meant. Without it,
 * planning next week and generating its list left the tab on this week's empty
 * one, with no way through to the list just built.
 */
export function activeListWeekStart(
  today: Date,
  weekStartDow: number,
  thisWeek: WeekListState,
  nextWeek: WeekListState,
): string {
  const current = weekStart(today, weekStartDow);
  if (thisWeek.status === 'done') return addDays(current, 7);
  if (!thisWeek.hasList && nextWeek.hasList) return addDays(current, 7);
  return current;
}

/** A plan day that is already over: its date is before today. */
export function isPastDay(start: string, day: number, today: Date): boolean {
  return addDays(start, day) < localDate(today);
}
