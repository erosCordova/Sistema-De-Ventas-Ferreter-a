/** Utilidades monetarias e impositivas. Todo cálculo pasa por aquí y está cubierto por tests. */

export const IGV_RATE = 0.18;

/** Redondeo comercial a 2 decimales (evita 0.1 + 0.2). */
export function round2(value: number): number {
  const scaled = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(scaled, -0) ? 0 : scaled;
}

/** Redondeo a 4 decimales: costo promedio ponderado. */
export function round4(value: number): number {
  const scaled = Math.round((value + Number.EPSILON) * 10000) / 10000;
  return Object.is(scaled, -0) ? 0 : scaled;
}

/** Redondeo a 6 decimales: precio sin IGV derivado de un precio de lista con IGV. */
export function round6(value: number): number {
  const scaled = Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;
  return Object.is(scaled, -0) ? 0 : scaled;
}

export function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export type Totals = { subtotal: number; igv: number; total: number };

/**
 * Totales de un documento: subtotal sin IGV, IGV 18% y total.
 * Cuando el neto trae más de 2 decimales (viene de un precio con IGV incluido),
 * el total respeta ese precio: S/ 57.00 sigue siendo S/ 57.00 y no 57.01.
 */
export function computeTotals(subtotalSinIgv: number, rate = IGV_RATE): Totals {
  const subtotal = round2(subtotalSinIgv);
  const igv = round2(subtotalSinIgv * rate + (subtotalSinIgv - subtotal));
  return { subtotal, igv, total: round2(subtotal + igv) };
}

/** Costo promedio ponderado tras una compra. */
export function weightedAverageCost(
  stockActual: number,
  costoActual: number,
  cantidadIngreso: number,
  costoIngreso: number,
): number {
  const stockTotal = stockActual + cantidadIngreso;
  if (stockTotal <= 0) return round4(costoIngreso);
  const valorActual = stockActual * costoActual;
  const valorIngreso = cantidadIngreso * costoIngreso;
  return round4((valorActual + valorIngreso) / stockTotal);
}

/** Valorización de inventario a un costo dado. */
export function stockValue(stock: number, costo: number): number {
  return round2(stock * costo);
}

/**
 * Importes por línea con IGV para mostrar al cliente. El neto de cada línea está
 * redondeado, así que la diferencia de céntimos se ajusta en la línea mayor para
 * que las líneas sumen exactamente lo cobrado.
 */
export function grossLines(netLines: number[], total: number, rate = IGV_RATE): number[] {
  const gross = netLines.map((net) => round2(net * (1 + rate)));
  if (gross.length === 0) return gross;
  const difference = round2(total - gross.reduce((acc, value) => acc + value, 0));
  if (difference !== 0) {
    const largest = gross.indexOf(Math.max(...gross));
    gross[largest] = round2(gross[largest] + difference);
  }
  return gross;
}
