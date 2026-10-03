import { describe, expect, test } from 'vitest';
import {
  activeWeekStart,
  addDays,
  dayLabel,
  isDateString,
  isPastDay,
  weekName,
  weekRangeLabel,
} from './weeks';

// Wednesday Sep 16 2026, late evening: toISOString would already say the 17th in UTC-7.
const wednesdayNight = new Date(2026, 8, 16, 23, 30);

test('addDays crosses months and years on local dates', () => {
  expect(addDays('2026-09-27', 6)).toBe('2026-10-03');
  expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  expect(addDays('2026-09-13', -7)).toBe('2026-09-06');
});

test('addDays across a DST change stays on whole days', () => {
  expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
  expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
});

test('isDateString accepts real dates only', () => {
  expect(isDateString('2026-09-13')).toBe(true);
  expect(isDateString('2026-02-30')).toBe(false);
  expect(isDateString('next')).toBe(false);
  expect(isDateString(undefined)).toBe(false);
});

test('day labels count from the week start', () => {
  expect(dayLabel('2026-09-13', 0)).toEqual({ weekday: 'SUN', date: '13' });
  expect(dayLabel('2026-09-14', 6)).toEqual({ weekday: 'SUN', date: '20' });
});

test('week range label', () => {
  expect(weekRangeLabel('2026-09-14')).toBe('Sep 14 – 20');
  expect(weekRangeLabel('2026-09-27')).toBe('Sep 27 – Oct 3');
});

test('week names relative to today', () => {
  expect(weekName('2026-09-13', wednesdayNight, 0)).toBe('This week');
  expect(weekName('2026-09-20', wednesdayNight, 0)).toBe('Next week');
  expect(weekName('2026-09-06', wednesdayNight, 0)).toBe('Last week');
  expect(weekName('2026-09-27', wednesdayNight, 0)).toBe('Week of Sep 27 – Oct 3');
});

describe('activeWeekStart', () => {
  // The done rule and the Shop tab's list rule were both removed on
  // 2026-09-21: docs/specs/FIX-open-on-current-week.md.
  test('the week containing today, whatever this week s plan says', () => {
    expect(activeWeekStart(wednesdayNight, 0)).toBe('2026-09-13');
  });

  test('a finished week does not push the app forward', () => {
    expect(activeWeekStart(wednesdayNight, 0)).toBe('2026-09-13');
  });

  test('uses the week start day', () => {
    expect(activeWeekStart(wednesdayNight, 1)).toBe('2026-09-14');
  });

  test('a start day later in the week than today looks back, not forward', () => {
    // Sunday the 13th with weeks starting Monday belongs to the 7th.
    expect(activeWeekStart(new Date(2026, 8, 13, 20, 0), 1)).toBe('2026-09-07');
  });
});

test('past days are the ones before today, not today', () => {
  expect(isPastDay('2026-09-13', 2, wednesdayNight)).toBe(true); // Tue
  expect(isPastDay('2026-09-13', 3, wednesdayNight)).toBe(false); // Wed, today
  expect(isPastDay('2026-09-13', 4, wednesdayNight)).toBe(false);
});
