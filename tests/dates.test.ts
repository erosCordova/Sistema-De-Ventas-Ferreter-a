import { describe, expect, it } from "vitest";
import { endOfDay, parseDay, rangeBounds, startOfDay, todayInBusinessTimeZone } from "@/core/dates";
import { date as formatDate } from "@/lib/format";

describe("calendario comercial de Lima", () => {
  it("convierte el inicio y cierre del día local a sus límites UTC correctos", () => {
    const day = parseDay("2026-12-10");
    expect(day?.toISOString()).toBe("2026-12-10T05:00:00.000Z");
    expect(endOfDay(day!).toISOString()).toBe("2026-12-11T04:59:59.999Z");
  });

  it("mantiene el mismo día local cuando UTC ya pasó la medianoche", () => {
    const instant = new Date("2026-12-11T02:30:00.000Z");
    expect(todayInBusinessTimeZone(instant)).toBe("2026-12-10");
    expect(startOfDay(instant).toISOString()).toBe("2026-12-10T05:00:00.000Z");
  });

  it("construye límites inclusivos para un filtro de un solo día", () => {
    const bounds = rangeBounds("2026-12-10", "2026-12-10");
    expect(bounds.start.toISOString()).toBe("2026-12-10T05:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2026-12-11T04:59:59.999Z");
    expect(bounds.from).toBe("2026-12-10");
    expect(bounds.to).toBe("2026-12-10");
  });

  it("muestra una fecha SQL sin hora en el mismo día calendario de Lima", () => {
    expect(formatDate("2026-12-10")).toBe("10/12/2026");
  });

  it("rechaza fechas inexistentes", () => {
    expect(parseDay("2026-02-30")).toBeNull();
  });
});
