import { isIsoDate } from './time.js';

export interface CalendarDay { date: string; day: number; inMonth: boolean }
export interface CalendarWeek { start: string; week: number; year: number; days: CalendarDay[] }

const DAY = 86_400_000;
const validMonth = (year: number, month: number) => Number.isInteger(year) && year >= 1 && year <= 9999 && Number.isInteger(month) && month >= 0 && month <= 11;

// Date.UTC remaps years 0..99 to 1900..1999, so construct with setUTCFullYear.
function utcDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}
const dateText = (date: Date) => date.toISOString().split('T')[0];

/** Calendar quarters intersecting the visible timeline, measured in UTC days. */
export function quarterTicks(start: number, end: number): { date: number; next: number; label: string; year: string }[] {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  const first = new Date(start);
  const quarter = utcDate(first.getUTCFullYear(), Math.floor(first.getUTCMonth() / 3) * 3, 1);
  quarter.setUTCHours(12);
  const ticks = [];
  while (+quarter < end) {
    const year = String(quarter.getUTCFullYear());
    const label = `Q${quarter.getUTCMonth() / 3 + 1}`;
    const date = Math.max(start, +quarter);
    quarter.setUTCMonth(quarter.getUTCMonth() + 3);
    ticks.push({ date, next: Math.min(end, +quarter), label, year });
  }
  return ticks;
}

function weekOf(date: Date): { week: number; year: number } {
  const thursday = new Date(+date);
  thursday.setUTCDate(thursday.getUTCDate() + 3 - (thursday.getUTCDay() + 6) % 7);
  const year = thursday.getUTCFullYear();
  const firstThursday = utcDate(year, 0, 4);
  firstThursday.setUTCDate(firstThursday.getUTCDate() + 3 - (firstThursday.getUTCDay() + 6) % 7);
  return { week: 1 + Math.round((+thursday - +firstThursday) / (7 * DAY)), year };
}

/** ISO 8601 week: Monday first; week 1 contains January 4. */
export function isoWeek(date: string): { week: number; year: number } | null {
  if (!isIsoDate(date) || Number(date.slice(0, 4)) < 1) return null;
  return weekOf(new Date(`${date}T00:00:00Z`));
}

/** Six complete Monday-to-Sunday rows, including neighboring month dates. */
export function monthGrid(year: number, month: number): CalendarWeek[] {
  if (!validMonth(year, month)) return [];
  const first = utcDate(year, month, 1);
  first.setUTCDate(first.getUTCDate() - (first.getUTCDay() + 6) % 7);
  return Array.from({ length: 6 }, (_, row) => {
    const monday = new Date(+first + row * 7 * DAY);
    return {
      start: dateText(monday), ...weekOf(monday),
      days: Array.from({ length: 7 }, (_, column) => {
        const date = new Date(+monday + column * DAY);
        return { date: dateText(date), day: date.getUTCDate(), inMonth: date.getUTCFullYear() === year && date.getUTCMonth() === month };
      }),
    };
  });
}

export function monthShift(year: number, month: number, delta: number): { year: number; month: number } | null {
  if (!validMonth(year, month) || !Number.isSafeInteger(delta)) return null;
  const total = year * 12 + month + delta;
  if (!Number.isSafeInteger(total)) return null;
  const shiftedYear = Math.floor(total / 12);
  const shiftedMonth = total - shiftedYear * 12;
  return validMonth(shiftedYear, shiftedMonth) ? { year: shiftedYear, month: shiftedMonth } : null;
}
