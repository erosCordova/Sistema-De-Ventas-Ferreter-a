/**
 * Reportes de un periodo. Lo devuelto se descuenta de la venta original, así el
 * total de un día baja cuando el cliente regresa mercadería de ese día.
 */
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { onlineOrders, products, returnItems, returns, saleItems, sales } from "@/db/schema";
import { isoDay, parseDay, rangeBounds } from "@/core/dates";
import { badRequest } from "@/core/errors";
import { grossLines, round2, toNumber } from "@/core/money";
import type { Report, ReportSale } from "@/lib/types";

const MAX_DAYS = 366;
const DAY = 24 * 60 * 60 * 1000;

export async function getReport(from?: string, to?: string): Promise<Report> {
  const range = rangeBounds(from, to);
  if (range.start > range.end) throw badRequest("La fecha inicial es posterior a la final");
  const days = Math.round((range.end.getTime() - range.start.getTime()) / DAY);
  if (days > MAX_DAYS) throw badRequest("Elige un periodo de un año como máximo");

  const db = await getDb();
  const rows = await db
    .select()
    .from(sales)
    .where(and(gte(sales.createdAt, range.start), lte(sales.createdAt, range.end)))
    .orderBy(asc(sales.id));
  const ids = rows.map((row) => row.id);

  const items = ids.length
    ? await db
        .select({
          saleId: saleItems.saleId,
          productId: saleItems.productId,
          quantity: saleItems.quantity,
          lineSubtotal: saleItems.lineSubtotal,
          unitCost: saleItems.unitCost,
          name: products.name,
          sku: products.sku,
        })
        .from(saleItems)
        .innerJoin(products, eq(products.id, saleItems.productId))
        .where(inArray(saleItems.saleId, ids))
    : [];
  const returned = ids.length
    ? await db
        .select({
          saleId: returns.referenceId,
          returnId: returns.id,
          total: returns.total,
          productId: returnItems.productId,
          quantity: returnItems.quantity,
          lineSubtotal: returnItems.lineSubtotal,
        })
        .from(returns)
        .innerJoin(returnItems, eq(returnItems.returnId, returns.id))
        .where(and(eq(returns.type, "venta"), inArray(returns.referenceId, ids)))
    : [];
  const orders = ids.length
    ? await db
        .select({ saleId: onlineOrders.saleId, deliveryFee: onlineOrders.deliveryFee })
        .from(onlineOrders)
        .where(inArray(onlineOrders.saleId, ids))
    : [];

  const online = new Map(orders.map((order) => [order.saleId!, toNumber(order.deliveryFee)]));
  // Cada devolución aparece una vez por línea: su total se toma una sola vez.
  const refundTotals = new Map<number, number>();
  const seenReturns = new Set<number>();
  for (const row of returned) {
    if (seenReturns.has(row.returnId)) continue;
    seenReturns.add(row.returnId);
    refundTotals.set(row.saleId, round2((refundTotals.get(row.saleId) ?? 0) + toNumber(row.total)));
  }

  const grouping = days > 62 ? "mes" : "dia";
  const keyOf = (value: Date) => (grouping === "mes" ? isoDay(value).slice(0, 7) : isoDay(value));
  const series = new Map<string, { total: number; count: number }>();
  for (let time = parseDay(range.from)!.getTime(); time <= range.end.getTime(); time += DAY) {
    const key = keyOf(new Date(time));
    if (!series.has(key)) series.set(key, { total: 0, count: 0 });
  }

  const summary: Report["summary"] = {
    salesCount: 0, voidedCount: 0, gross: 0, refunded: 0, net: 0, igv: 0, ticket: 0, profit: 0,
    unitsWithoutCost: 0, onlineCount: 0, onlineTotal: 0, counterCount: 0, counterTotal: 0, deliveryFees: 0,
  };
  const byMethod = new Map<string, { count: number; total: number }>();
  const byProduct = new Map<number, Report["topProducts"][number]>();
  const detail: ReportSale[] = [];

  for (const sale of rows) {
    const total = toNumber(sale.total);
    const refunded = refundTotals.get(sale.id) ?? 0;
    const channel = online.has(sale.id) ? "linea" : "caja";
    detail.push({
      number: sale.number ?? "",
      createdAt: sale.createdAt.toISOString(),
      customerName: sale.customerName,
      customerDoc: sale.customerDoc,
      method: sale.method,
      channel,
      status: sale.status,
      subtotal: toNumber(sale.subtotal),
      igv: toNumber(sale.igv),
      total,
      refunded,
    });
    // Una venta anulada se devolvió entera: no suma nada.
    if (sale.status === "anulada") {
      summary.voidedCount += 1;
      continue;
    }

    const net = round2(total - refunded);
    summary.salesCount += 1;
    summary.gross = round2(summary.gross + total);
    summary.refunded = round2(summary.refunded + refunded);
    summary.net = round2(summary.net + net);
    summary.igv = round2(summary.igv + (total > 0 ? (toNumber(sale.igv) * net) / total : 0));
    summary.deliveryFees = round2(summary.deliveryFees + (online.get(sale.id) ?? 0));
    if (channel === "linea") {
      summary.onlineCount += 1;
      summary.onlineTotal = round2(summary.onlineTotal + net);
    } else {
      summary.counterCount += 1;
      summary.counterTotal = round2(summary.counterTotal + net);
    }

    const method = byMethod.get(sale.method) ?? { count: 0, total: 0 };
    byMethod.set(sale.method, { count: method.count + 1, total: round2(method.total + net) });

    const bucket = series.get(keyOf(sale.createdAt));
    if (bucket) {
      bucket.total = round2(bucket.total + net);
      bucket.count += 1;
    }

    const lines = items.filter((item) => item.saleId === sale.id);
    const amounts = grossLines(lines.map((line) => toNumber(line.lineSubtotal)), total);
    lines.forEach((line, index) => {
      const back = returned.filter((row) => row.saleId === sale.id && row.productId === line.productId);
      const units = line.quantity - back.reduce((acc, row) => acc + row.quantity, 0);
      if (units <= 0) return;
      const share = units / line.quantity;
      const unitCost = toNumber(line.unitCost);
      const profit = toNumber(line.lineSubtotal) * share - unitCost * units;
      const product = byProduct.get(line.productId) ?? { productId: line.productId, name: line.name, sku: line.sku, units: 0, total: 0, profit: 0 };
      product.units += units;
      product.total = round2(product.total + amounts[index] * share);
      product.profit = round2(product.profit + profit);
      byProduct.set(line.productId, product);
      summary.profit = round2(summary.profit + profit);
      if (unitCost === 0) summary.unitsWithoutCost += units;
    });
  }

  summary.ticket = summary.salesCount ? round2(summary.net / summary.salesCount) : 0;

  return {
    from: range.from,
    to: range.to,
    grouping,
    summary,
    series: [...series.entries()].map(([key, value]) => ({ key, ...value })),
    byMethod: [...byMethod.entries()].map(([method, value]) => ({ method, ...value })).sort((a, b) => b.total - a.total),
    topProducts: [...byProduct.values()].sort((a, b) => b.total - a.total).slice(0, 15),
    sales: detail.reverse(),
  };
}
