/** Límites de fecha en UTC, formato de entrada: YYYY-MM-DD. */

export function parseDay(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const date = new Date(`${value.trim()}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function startOfDay(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export function endOfDay(value: Date): Date {
  return new Date(startOfDay(value).getTime() + 24 * 60 * 60 * 1000 - 1);
}

export function dayBounds(day?: string | null): { start: Date; end: Date } {
  const base = parseDay(day) ?? new Date();
  return { start: startOfDay(base), end: endOfDay(base) };
}

export function rangeBounds(
  from?: string | null,
  to?: string | null,
): { start: Date; end: Date; from: string; to: string } {
  const now = new Date();
  const toDate = parseDay(to) ?? now;
  const fromDate = parseDay(from) ?? new Date(startOfDay(toDate).getTime() - 29 * 24 * 60 * 60 * 1000);
  const start = startOfDay(fromDate);
  const end = endOfDay(toDate);
  return {
    start,
    end,
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}

export function isoDay(value: Date | string): string {
  return (typeof value === "string" ? new Date(value) : value).toISOString().slice(0, 10);
}
