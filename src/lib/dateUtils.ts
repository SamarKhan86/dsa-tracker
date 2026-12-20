const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface ParsedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

export interface MonthCalendarCell {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  inCurrentMonth: boolean;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
}

export interface FormatShortDateOptions {
  includeYear?: boolean;
  referenceYear?: number;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Strictly parses a `YYYY-MM-DD` date key into numeric parts, rejecting
 * non-existent calendar dates like `2026-02-30`.
 */
export function parseDateParts(dateStr: string): ParsedDateParts {
  const match = DATE_KEY_PATTERN.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: "${dateStr}"`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Non-existent calendar date: "${dateStr}"`);
  }

  return { year, month, day };
}

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    parseDateParts(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Formats a JS `Date` instance using its LOCAL calendar year/month/day.
 */
export function formatDateKey(date: Date): string {
  return formatParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * Returns today's local date as `YYYY-MM-DD` (never UTC-shifted).
 */
export function getTodayDate(now: Date = new Date()): string {
  return formatDateKey(now);
}

/**
 * Parses `YYYY-MM-DD` into a local midnight `Date` object.
 */
export function parseLocalDate(dateStr: string): Date {
  const { year, month, day } = parseDateParts(dateStr);
  return new Date(year, month - 1, day);
}

/**
 * Adds (or subtracts) integer calendar days to a `YYYY-MM-DD` date string.
 * Uses pure UTC calendar arithmetic so local timezone & DST transitions
 * can never cause off-by-one shifts.
 */
export function addDays(dateStr: string, days: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const wholeDays = Math.trunc(days);
  const shifted = new Date(Date.UTC(year, month - 1, day + wholeDays));
  return formatParts(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

/**
 * Signed integer day difference: `toDateStr - fromDateStr`.
 * Positive when `toDateStr` is after `fromDateStr`; negative when before.
 */
export function diffDays(fromDateStr: string, toDateStr: string): number {
  const from = parseDateParts(fromDateStr);
  const to = parseDateParts(toDateStr);
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / MS_PER_DAY);
}

/**
 * Returns day-of-week index for a `YYYY-MM-DD` date (`0` = Sun .. `6` = Sat).
 */
export function getDayOfWeek(dateStr: string): number {
  const { year, month, day } = parseDateParts(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * Formats `YYYY-MM-DD` concisely as `"Dec 20"` or `"Dec 20, 2027"`.
 */
export function formatShortDate(
  dateStr: string,
  options: FormatShortDateOptions = {},
): string {
  const { year, month, day } = parseDateParts(dateStr);
  const monthLabel = SHORT_MONTHS[month - 1];
  const shouldIncludeYear =
    options.includeYear === true ||
    (options.referenceYear !== undefined && options.referenceYear !== year);

  return shouldIncludeYear
    ? `${monthLabel} ${day}, ${year}`
    : `${monthLabel} ${day}`;
}

/**
 * Returns compact relative due label: `"3d overdue"`, `"Today"`, `"Tomorrow"`, `"in 5d"`.
 */
export function formatRelativeDue(
  dueDateStr: string,
  todayStr: string = getTodayDate(),
): string {
  const delta = diffDays(todayStr, dueDateStr);
  if (delta < 0) {
    return `${Math.abs(delta)}d overdue`;
  }
  if (delta === 0) {
    return 'Today';
  }
  if (delta === 1) {
    return 'Tomorrow';
  }
  return `in ${delta}d`;
}

/**
 * Returns inclusive list of `YYYY-MM-DD` strings from `startDateStr` to `endDateStr`.
 * Returns `[]` if `startDateStr > endDateStr`.
 */
export function getDateRange(
  startDateStr: string,
  endDateStr: string,
): string[] {
  const totalDays = diffDays(startDateStr, endDateStr);
  if (totalDays < 0) {
    return [];
  }

  const dates: string[] = [];
  for (let offset = 0; offset <= totalDays; offset += 1) {
    dates.push(addDays(startDateStr, offset));
  }
  return dates;
}

/**
 * Generates a fixed 6-week (42-cell) calendar grid for a given year and 1-indexed month (1-12).
 * Fixed 42 cells prevent vertical layout jumps across months.
 */
export function getMonthCalendarGrid(
  year: number,
  month: number,
  weekStartsOn: 0 | 1 = 0,
): MonthCalendarCell[] {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid month (expected 1-12): ${month}`);
  }
  if (!Number.isInteger(year) || year < 1) {
    throw new Error(`Invalid year: ${year}`);
  }

  const firstOfMonth = formatParts(year, month, 1);
  const firstDow = getDayOfWeek(firstOfMonth);
  const leadingDays = (firstDow - weekStartsOn + 7) % 7;
  const gridStartDate = addDays(firstOfMonth, -leadingDays);

  const cells: MonthCalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const date = addDays(gridStartDate, i);
    const parts = parseDateParts(date);
    cells.push({
      date,
      dayOfMonth: parts.day,
      inCurrentMonth: parts.year === year && parts.month === month,
      dayOfWeek: getDayOfWeek(date),
    });
  }

  return cells;
}
