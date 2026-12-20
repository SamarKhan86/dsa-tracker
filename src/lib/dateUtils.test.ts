import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  formatDateKey,
  formatRelativeDue,
  formatShortDate,
  getDateRange,
  getDayOfWeek,
  getMonthCalendarGrid,
  getTodayDate,
  isValidDateString,
  parseDateParts,
  parseLocalDate,
} from './dateUtils';

describe('dateUtils (local timezone-safe YYYY-MM-DD)', () => {
  it('formats local dates without UTC midnight off-by-one shifts', () => {
    // Local 00:15 AM should always stay on that same local calendar day even in UTC+5:30 or UTC-8
    const earlyMorning = new Date(2026, 11, 20, 0, 15, 0);
    const lateNight = new Date(2026, 11, 20, 23, 59, 59);

    expect(getTodayDate(earlyMorning)).toBe('2026-12-20');
    expect(getTodayDate(lateNight)).toBe('2026-12-20');
    expect(formatDateKey(parseLocalDate('2026-01-01'))).toBe('2026-01-01');
  });

  it('validates calendar dates strictly and rejects impossible dates', () => {
    expect(isValidDateString('2024-02-29')).toBe(true); // Leap year
    expect(isValidDateString('2026-02-29')).toBe(false); // Non-leap year
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
    expect(isValidDateString('2026-1-5')).toBe(false);
    expect(isValidDateString('not-a-date')).toBe(false);
    expect(() => parseDateParts('2026-04-31')).toThrow();
  });

  it('adds and diffs days cleanly across month, year, leap year, and DST boundaries', () => {
    expect(addDays('2026-12-20', 0)).toBe('2026-12-20');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');

    // US/EU spring-forward & fall-back DST weeks must remain exact integer days
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(diffDays('2026-03-07', '2026-03-09')).toBe(2);
    expect(diffDays('2026-10-31', '2026-11-02')).toBe(2);
    expect(diffDays('2026-12-23', '2026-12-20')).toBe(-3);
  });

  it('formats short dates and relative due labels deterministically', () => {
    expect(formatShortDate('2026-12-20')).toBe('Dec 20');
    expect(formatShortDate('2026-01-05', { includeYear: true })).toBe('Jan 5, 2026');
    expect(formatShortDate('2027-01-02', { referenceYear: 2026 })).toBe('Jan 2, 2027');
    expect(formatShortDate('2026-12-25', { referenceYear: 2026 })).toBe('Dec 25');

    expect(formatRelativeDue('2026-12-17', '2026-12-20')).toBe('3d overdue');
    expect(formatRelativeDue('2026-12-19', '2026-12-20')).toBe('1d overdue');
    expect(formatRelativeDue('2026-12-20', '2026-12-20')).toBe('Today');
    expect(formatRelativeDue('2026-12-21', '2026-12-20')).toBe('Tomorrow');
    expect(formatRelativeDue('2026-12-27', '2026-12-20')).toBe('in 7d');
  });

  it('builds inclusive date ranges and returns empty array for inverted bounds', () => {
    expect(getDateRange('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(getDateRange('2026-12-20', '2026-12-20')).toEqual(['2026-12-20']);
    expect(getDateRange('2026-12-22', '2026-12-20')).toEqual([]);
  });

  it('generates a 42-cell month calendar grid for Sunday-start and Monday-start weeks', () => {
    // Dec 2026: Dec 1 is a Tuesday (dayOfWeek = 2)
    expect(getDayOfWeek('2026-12-01')).toBe(2);

    const sunGrid = getMonthCalendarGrid(2026, 12, 0);
    expect(sunGrid).toHaveLength(42);
    expect(sunGrid[0]).toEqual({
      date: '2026-11-29',
      dayOfMonth: 29,
      inCurrentMonth: false,
      dayOfWeek: 0,
    });
    expect(sunGrid[2]).toEqual({
      date: '2026-12-01',
      dayOfMonth: 1,
      inCurrentMonth: true,
      dayOfWeek: 2,
    });
    const decDays = sunGrid.filter((c) => c.inCurrentMonth);
    expect(decDays).toHaveLength(31);
    expect(decDays[30].date).toBe('2026-12-31');

    const monGrid = getMonthCalendarGrid(2026, 12, 1);
    expect(monGrid).toHaveLength(42);
    expect(monGrid[0].date).toBe('2026-11-30');
    expect(monGrid[0].dayOfWeek).toBe(1);
    expect(monGrid[1].date).toBe('2026-12-01');
  });
});
