import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { onlineOrders, returns, sales } from "@/db/schema";
import { notFound } from "@/core/errors";
import { grossLines, round2, toNumber } from "@/core/money";
import { readReceiptToken } from "@/core/receipt-link";
import { orderNumber } from "@/core/store";
import type { PublicReceipt } from "@/lib/store-types";
import { getSale } from "./sales.service";
import { getSettings } from "./store.service";

/** Nota de venta que abre el cliente. El enlace firmado es su credencial. */
export async function getPublicReceipt(token: string): Promise<PublicReceipt> {
  const saleId = readReceiptToken(token);
  if (saleId === null) throw notFound("No encontramos ese comprobante. Revisa el enlace.");

  const db = await getDb();
  const [exists] = await db.select({ id: sales.id }).from(sales).where(eq(sales.id, saleId));
  if (!exists) throw notFound("No encontramos ese comprobante. Revisa el enlace.");

  const sale = await getSale(saleId);
  const [order] = await db
    .select({ id: onlineOrders.id, deliveryFee: onlineOrders.deliveryFee })
    .from(onlineOrders)
    .where(eq(onlineOrders.saleId, saleId));
  const [refunds] = await db
    .select({ total: sql<string>`coalesce(sum(${returns.total}), 0)` })
    .from(returns)
    .where(and(eq(returns.type, "venta"), eq(returns.referenceId, saleId)));
  const settings = await getSettings(db);

  const amounts = grossLines(
    sale.items.map((item) => item.lineSubtotal),
    sale.total,
  );
  const deliveryFee = toNumber(order?.deliveryFee);

  return {
    number: sale.number ?? "",
    createdAt: sale.createdAt,
    customerName: sale.customerName,
    customerDoc: sale.customerDoc,
    method: sale.method,
    status: sale.status,
    lines: sale.items.map((item, index) => ({
      name: item.name,
      unit: item.unit,
      quantity: item.quantity,
      amount: amounts[index],
    })),
    subtotal: sale.subtotal,
    igv: sale.igv,
    total: sale.total,
    deliveryFee,
    orderNumber: order ? orderNumber(order.id) : null,
    refunded: round2(toNumber(refunds?.total)),
    store: {
      storeName: settings.storeName,
      businessName: settings.businessName,
      ruc: settings.ruc,
      businessAddress: settings.businessAddress,
      whatsapp: settings.whatsapp,
    },
  };
}
