/** Clientes: se arman a partir de las ventas y los pedidos; no se registran aparte. */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { onlineOrders, returns, sales } from "@/db/schema";
import { ANONYMOUS_NAME, groupContacts, normalizeName, type Contact } from "@/core/customers";
import { round2, toNumber } from "@/core/money";
import { receiptToken } from "@/core/receipt-link";
import { normalizePhone, orderNumber, statusLabel } from "@/core/store";
import type { Customer, CustomerList, CustomerEntry } from "@/lib/types";

const MAX_ROWS = 5000;
const MAX_HISTORY = 30;
const OPEN = ["nuevo", "confirmado", "preparado", "en_camino"];

type CustomerRecord = Contact & { entry: CustomerEntry | null; spent: number; counts: boolean; open: boolean };

/** Lo devuelto de cada venta, con IGV. */
export async function refundsBySale(saleIds: number[]): Promise<Map<number, number>> {
  if (saleIds.length === 0) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ saleId: returns.referenceId, total: sql<string>`coalesce(sum(${returns.total}), 0)` })
    .from(returns)
    .where(and(eq(returns.type, "venta"), inArray(returns.referenceId, saleIds)))
    .groupBy(returns.referenceId);
  return new Map(rows.map((row) => [row.saleId, toNumber(row.total)]));
}

export async function listCustomers(): Promise<CustomerList> {
  const db = await getDb();
  const saleRows = await db.select().from(sales).orderBy(desc(sales.id)).limit(MAX_ROWS);
  const orderRows = await db.select().from(onlineOrders).orderBy(desc(onlineOrders.id)).limit(MAX_ROWS);
  const refunds = await refundsBySale(saleRows.map((row) => row.id));

  const saleById = new Map(saleRows.map((row) => [row.id, row]));
  const orderedSales = new Set<number>();
  const records: CustomerRecord[] = [];

  for (const order of orderRows) {
    const sale = order.saleId === null ? undefined : saleById.get(order.saleId);
    if (sale) orderedSales.add(sale.id);
    const completed = sale?.status === "completada";
    const spent = sale && completed ? round2(toNumber(sale.total) - (refunds.get(sale.id) ?? 0)) : 0;
    records.push({
      name: order.customerName,
      doc: order.customerDoc,
      phone: normalizePhone(order.customerPhone),
      email: order.customerEmail,
      spent,
      counts: completed,
      open: OPEN.includes(order.status),
      entry: {
        kind: sale ? "venta" : "pedido",
        label: sale?.number ?? orderNumber(order.id),
        date: (sale?.createdAt ?? order.createdAt).toISOString(),
        total: sale ? toNumber(sale.total) : toNumber(order.total),
        channel: "linea",
        status: sale?.status === "anulada" ? "Devuelta" : statusLabel(order.status, order.deliveryType),
        path: sale ? `/tienda/comprobante/${receiptToken(sale.id)}` : `/tienda/pedido/${order.token}`,
      },
    });
  }

  for (const sale of saleRows) {
    if (orderedSales.has(sale.id)) continue;
    const completed = sale.status === "completada";
    records.push({
      name: sale.customerName,
      doc: sale.customerDoc,
      phone: null,
      email: null,
      spent: completed ? round2(toNumber(sale.total) - (refunds.get(sale.id) ?? 0)) : 0,
      counts: completed,
      open: false,
      entry: {
        kind: "venta",
        label: sale.number ?? "",
        date: sale.createdAt.toISOString(),
        total: toNumber(sale.total),
        channel: "caja",
        status: completed ? "Completada" : "Devuelta",
        path: `/tienda/comprobante/${receiptToken(sale.id)}`,
      },
    });
  }

  // Del más reciente al más antiguo: así el nombre y el contacto son los últimos.
  records.sort((a, b) => (b.entry?.date ?? "").localeCompare(a.entry?.date ?? ""));
  const groups = groupContacts(records);

  const customers = new Map<number, Customer>();
  let anonymousSales = 0;
  let anonymousTotal = 0;

  records.forEach((record, index) => {
    const group = groups[index];
    if (group === -1) {
      if (record.counts) {
        anonymousSales += 1;
        anonymousTotal = round2(anonymousTotal + record.spent);
      }
      return;
    }
    let customer = customers.get(group);
    if (!customer) {
      customer = { id: group, name: "", doc: null, phone: null, email: null, purchases: 0, total: 0, openOrders: 0, lastAt: record.entry!.date, history: [] };
      customers.set(group, customer);
    }
    if (!customer.name && normalizeName(record.name) !== ANONYMOUS_NAME) customer.name = record.name;
    customer.doc ??= record.doc;
    customer.phone ??= record.phone;
    customer.email ??= record.email;
    if (record.counts) {
      customer.purchases += 1;
      customer.total = round2(customer.total + record.spent);
    }
    if (record.open) customer.openOrders += 1;
    if (record.entry && customer.history.length < MAX_HISTORY) customer.history.push(record.entry);
  });

  const list = [...customers.values()]
    .map((customer) => ({ ...customer, name: customer.name || "Cliente sin nombre" }))
    .sort((a, b) => b.total - a.total || b.lastAt.localeCompare(a.lastAt));

  return { customers: list, anonymousSales, anonymousTotal };
}
