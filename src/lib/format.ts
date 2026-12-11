import { parseDay, todayInBusinessTimeZone } from "@/core/dates";

const currencyFormatter = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat("es-PE");

const dateFormatter = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const money = (value: number | string | null | undefined): string =>
  currencyFormatter.format(Number(value ?? 0));

export const integer = (value: number | string | null | undefined): string =>
  numberFormatter.format(Number(value ?? 0));

export const percent = (value: number): string => `${value.toFixed(1)} %`;

function displayDate(value: string | Date): Date {
  if (typeof value === "string") {
    const dateOnly = value.trim();
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(dateOnly)) {
      // Una fecha SQL sin hora representa medianoche en Lima, no medianoche UTC.
      return parseDay(dateOnly) ?? new Date(value);
    }
    return new Date(value);
  }
  return value;
}

export const date = (value: string | Date | null | undefined): string =>
  value ? dateFormatter.format(displayDate(value)) : "—";

export const dateTime = (value: string | Date | null | undefined): string =>
  value ? dateTimeFormatter.format(displayDate(value)) : "—";

export const todayInput = (): string => todayInBusinessTimeZone();

export const daysAgoInput = (days: number): string =>
  todayInBusinessTimeZone(new Date(Date.now() - days * 24 * 60 * 60 * 1000));

export const METHOD_LABELS: Record<string, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  yape: "Yape / Plin",
  transferencia: "Transferencia",
};

export const ROLE_LABELS: Record<string, string> = {
  admin: "Administrador",
  vendedor: "Vendedor",
  almacenero: "Almacenero",
};
