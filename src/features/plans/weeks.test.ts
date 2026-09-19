import { describe, expect, test } from 'vitest';
import {
  activeListWeekStart,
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
  test('this week when it has no plan or is not done', () => {
    expect(activeWeekStart(wednesdayNight, 0, null)).toBe('2026-09-13');
    expect(activeWeekStart(wednesdayNight, 0, 'shopping')).toBe('2026-09-13');
  });
  test('next week once this week is done', () => {
    expect(activeWeekStart(wednesdayNight, 0, 'done')).toBe('2026-09-20');
  });
  test('uses the week start day', () => {
    expect(activeWeekStart(wednesdayNight, 1, 'done')).toBe('2026-09-21');
  });
});

describe('activeListWeekStart', () => {
  const none = { status: null, hasList: false };
  const list = { status: 'shopping', hasList: true };

  test('this week, when this week has the list', () => {
    expect(activeListWeekStart(wednesdayNight, 0, list, none)).toBe('2026-09-13');
    expect(activeListWeekStart(wednesdayNight, 0, list, list)).toBe('2026-09-13');
  });

  test('next week when only next week has a list built', () => {
    expect(activeListWeekStart(wednesdayNight, 0, none, list)).toBe('2026-09-20');
  });

  test('next week once this week is done, list or no list', () => {
    expect(activeListWeekStart(wednesdayNight, 0, { status: 'done', hasList: true }, none)).toBe(
      '2026-09-20',
    );
  });

  test('this week when neither week has one, so a new list lands where expected', () => {
    expect(activeListWeekStart(wednesdayNight, 0, none, none)).toBe('2026-09-13');
  });

  test('uses the week start day', () => {
    expect(activeListWeekStart(wednesdayNight, 1, none, list)).toBe('2026-09-21');
  });
});

test('past days are the ones before today, not today', () => {
  expect(isPastDay('2026-09-13', 2, wednesdayNight)).toBe(true); // Tue
  expect(isPastDay('2026-09-13', 3, wednesdayNight)).toBe(false); // Wed, today
  expect(isPastDay('2026-09-13', 4, wednesdayNight)).toBe(false);
});
