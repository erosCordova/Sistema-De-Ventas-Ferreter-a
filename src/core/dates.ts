/** Límites de fecha para el calendario comercial de Perú (America/Lima). */

export const BUSINESS_TIME_ZONE = "America/Lima";

function partsInBusinessTimeZone(value: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: string): number => Number(parts.find((item) => item.type === type)?.value ?? 0);
  return { year: part("year"), month: part("month"), day: part("day") };
}

function dateKey(parts: { year: number; month: number; day: number }): string {
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function parseDay(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null;
  }

  // Perú usa UTC-5 sin cambio estacional: la medianoche local equivale a 05:00Z.
  return new Date(Date.UTC(year, month - 1, day, 5, 0, 0, 0));
}

export function startOfDay(value: Date): Date {
  const { year, month, day } = partsInBusinessTimeZone(value);
  return new Date(Date.UTC(year, month - 1, day, 5, 0, 0, 0));
}

export function endOfDay(value: Date): Date {
  const start = startOfDay(value);
  const nextDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 1, 5));
  return new Date(nextDay.getTime() - 1);
}

function shiftCalendarDays(value: Date, days: number): Date {
  const start = startOfDay(value);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + days, 5));
}

export function todayInBusinessTimeZone(value = new Date()): string {
  return dateKey(partsInBusinessTimeZone(value));
}

export function dayBounds(day?: string | null): { start: Date; end: Date } {
  const base = parseDay(day) ?? startOfDay(new Date());
  return { start: startOfDay(base), end: endOfDay(base) };
}

export function rangeBounds(
  from?: string | null,
  to?: string | null,
): { start: Date; end: Date; from: string; to: string } {
  const toDate = parseDay(to) ?? startOfDay(new Date());
  const fromDate = parseDay(from) ?? shiftCalendarDays(toDate, -29);
  const start = startOfDay(fromDate);
  const end = endOfDay(toDate);
  return {
    start,
    end,
    from: dateKey(partsInBusinessTimeZone(start)),
    to: dateKey(partsInBusinessTimeZone(end)),
  };
}

export function isoDay(value: Date | string): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim();
  const date = typeof value === "string" ? new Date(value) : value;
  return dateKey(partsInBusinessTimeZone(date));
}
