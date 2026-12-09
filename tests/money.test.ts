import { describe, expect, it } from "vitest";
import {
  computeTotals,
  round2,
  round4,
  toNumber,
  weightedAverageCost,
} from "@/core/money";

describe("redondeo monetario", () => {
  it("redondea a dos decimales sin errores de coma flotante", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(10.005)).toBe(10.01);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(-0.001)).toBe(0);
  });

  it("redondea costos a cuatro decimales", () => {
    expect(round4(0.3333333)).toBe(0.3333);
    expect(round4(12.5)).toBe(12.5);
  });

  it("convierte de forma segura valores de la base de datos", () => {
    expect(toNumber("12.50")).toBe(12.5);
    expect(toNumber(null)).toBe(0);
    expect(toNumber(undefined, 7)).toBe(7);
    expect(toNumber("no-numero", 3)).toBe(3);
  });
});

describe("totales con IGV", () => {
  it("calcula subtotal, IGV 18 % y total", () => {
    expect(computeTotals(100)).toEqual({ subtotal: 100, igv: 18, total: 118 });
  });

  it("redondea el IGV al céntimo", () => {
    expect(computeTotals(33.33)).toEqual({ subtotal: 33.33, igv: 6, total: 39.33 });
  });

  it("soporta totales en cero", () => {
    expect(computeTotals(0)).toEqual({ subtotal: 0, igv: 0, total: 0 });
  });
});

describe("costo promedio ponderado", () => {
  it("promedia entre stock existente y la nueva compra", () => {
    expect(weightedAverageCost(10, 20, 10, 30)).toBe(25);
  });

  it("usa el costo de compra cuando no hay stock previo", () => {
    expect(weightedAverageCost(0, 0, 5, 12.3456)).toBe(12.3456);
  });

  it("no divide por cero si la cantidad es inválida", () => {
    expect(weightedAverageCost(0, 15, 0, 15)).toBe(15);
  });
});
