import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { getDb, type Transaction } from "@/db/client";
import {
  cashMovements,
  kardexMovements,
  productListings,
  products,
  saleItems,
  sales,
  users,
} from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { badRequest, conflict, notFound } from "@/core/errors";
import { netAt, resolveUnitPrice } from "@/core/list-price";
import { computeTotals, round2, round4, toNumber } from "@/core/money";
import { receiptToken } from "@/core/receipt-link";
import { rangeBounds } from "@/core/dates";
import type { SaleInput } from "@/schemas/commerce";

export type SaleItemDto = {
  id: number;
  productId: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
  unitCost: number;
};

export type SaleDto = {
  id: number;
  number: string | null;
  customerName: string;
  customerDoc: string | null;
  userName: string;
  subtotal: number;
  igv: number;
  total: number;
  method: string;
  status: "completada" | "anulada";
  createdAt: string;
  items: SaleItemDto[];
  totalUnits: number;
  /** Identificador firmado del comprobante que se comparte con el cliente. */
  receiptToken: string;
};

export type SaleFilters = {
  from?: string;
  to?: string;
  status?: "completada" | "anulada";
  search?: string;
  limit?: number;
};

type SaleRow = typeof sales.$inferSelect;

function toSaleDto(row: SaleRow & { userName?: string | null }, items: SaleItemDto[]): SaleDto {
  return {
    id: row.id,
    number: row.number,
    customerName: row.customerName,
    customerDoc: row.customerDoc,
    userName: row.userName ?? "",
    subtotal: toNumber(row.subtotal),
    igv: toNumber(row.igv),
    total: toNumber(row.total),
    method: row.method,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    items,
    totalUnits: items.reduce((acc, item) => acc + item.quantity, 0),
    receiptToken: receiptToken(row.id),
  };
}

async function loadSaleItems(saleIds: number[]): Promise<Map<number, SaleItemDto[]>> {
  const map = new Map<number, SaleItemDto[]>();
  if (saleIds.length === 0) return map;
  const db = await getDb();

  const rows = await db
    .select({
      id: saleItems.id,
      saleId: saleItems.saleId,
      productId: saleItems.productId,
      quantity: saleItems.quantity,
      unitPrice: saleItems.unitPrice,
      lineSubtotal: saleItems.lineSubtotal,
      unitCost: saleItems.unitCost,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
    })
    .from(saleItems)
    .innerJoin(products, eq(products.id, saleItems.productId))
    .where(inArray(saleItems.saleId, saleIds))
    .orderBy(asc(saleItems.id));

  for (const row of rows) {
    const list = map.get(row.saleId) ?? [];
    list.push({
      id: row.id,
      productId: row.productId,
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      quantity: row.quantity,
      unitPrice: toNumber(row.unitPrice),
      lineSubtotal: toNumber(row.lineSubtotal),
      unitCost: toNumber(row.unitCost),
    });
    map.set(row.saleId, list);
  }
  return map;
}

export async function listSales(filters: SaleFilters = {}) {
  const db = await getDb();
  const { start, end } = rangeBounds(filters.from, filters.to);
  const conditions = [gte(sales.createdAt, start), lte(sales.createdAt, end)];

  if (filters.status) conditions.push(eq(sales.status, filters.status));
  if (filters.search) {
    const like = `%${filters.search}%`;
    conditions.push(
      or(ilike(sales.number, like), ilike(sales.customerName, like), ilike(sales.customerDoc, like))!,
    );
  }

  const rows = await db
    .select({
      id: sales.id,
      number: sales.number,
      customerName: sales.customerName,
      customerDoc: sales.customerDoc,
      userId: sales.userId,
      subtotal: sales.subtotal,
      igv: sales.igv,
      total: sales.total,
      method: sales.method,
      status: sales.status,
      createdAt: sales.createdAt,
      userName: users.name,
    })
    .from(sales)
    .innerJoin(users, eq(users.id, sales.userId))
    .where(and(...conditions))
    .orderBy(desc(sales.id))
    .limit(filters.limit ?? 100);

  const itemsBySale = await loadSaleItems(rows.map((row) => row.id));
  return rows.map((row) => toSaleDto(row, itemsBySale.get(row.id) ?? []));
}

export async function getSale(id: number): Promise<SaleDto> {
  const db = await getDb();
  const [row] = await db
    .select({
      id: sales.id,
      number: sales.number,
      customerName: sales.customerName,
      customerDoc: sales.customerDoc,
      userId: sales.userId,
      subtotal: sales.subtotal,
      igv: sales.igv,
      total: sales.total,
      method: sales.method,
      status: sales.status,
      createdAt: sales.createdAt,
      userName: users.name,
    })
    .from(sales)
    .innerJoin(users, eq(users.id, sales.userId))
    .where(eq(sales.id, id));

  if (!row) throw notFound("Venta no encontrada");
  const itemsBySale = await loadSaleItems([id]);
  return toSaleDto(row, itemsBySale.get(id) ?? []);
}

/**
 * Registra una venta completa en una sola transacción:
 * valida stock con bloqueo de fila, emite boleta con IGV, descuenta inventario,
 * deja el movimiento de Kardex y el ingreso de caja.
 */
export type SaleLineInput = {
  productId: number;
  quantity: number;
  /** Precio sin IGV ya pactado (pedidos en línea); si falta, el del producto. */
  unitPrice?: number;
};

export type SaleRegistration = {
  customerName?: string | null;
  customerDoc?: string | null;
  method: SaleInput["method"];
  items: SaleLineInput[];
};

/**
 * Registra una venta dentro de una transacción abierta: descuenta stock,
 * escribe el Kardex y el ingreso en caja. La comparten la venta manual y los
 * pedidos en línea.
 */
export async function registerSale(
  tx: Transaction,
  input: SaleRegistration,
  user: SessionUser,
): Promise<{ id: number; number: string; total: number }> {
  const quantities = new Map<number, number>();
  const agreedPrices = new Map<number, number>();
  for (const item of input.items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    if (item.unitPrice !== undefined) agreedPrices.set(item.productId, item.unitPrice);
  }

  const rows = await tx
    .select()
    .from(products)
    .where(inArray(products.id, [...quantities.keys()]))
    .for("update");

  const byId = new Map(rows.map((row) => [row.id, row]));
  const listings = await tx
    .select()
    .from(productListings)
    .where(inArray(productListings.productId, [...quantities.keys()]));
  const listingById = new Map(listings.map((row) => [row.productId, row]));
  const prepared: { product: typeof products.$inferSelect; quantity: number; unitPrice: number; unitCost: number; lineSubtotal: number }[] = [];

  for (const [productId, quantity] of quantities) {
    const product = byId.get(productId);
    if (!product) throw notFound(`El producto ${productId} no existe`);
    if (!product.active) throw badRequest(`${product.name} está inactivo y no se puede vender`);
    if (quantity > product.stock) {
      throw conflict(
        `Stock insuficiente de ${product.name}: disponible ${product.stock}, solicitado ${quantity}`,
        { productId, available: product.stock, requested: quantity },
      );
    }
    // Sin precio pactado rige el de lista, con el precio por caja si la cantidad alcanza.
    const unitPrice =
      agreedPrices.get(productId) ??
      netAt(resolveUnitPrice(toNumber(product.price), listingById.get(productId)), quantity);
    prepared.push({
      product,
      quantity,
      unitPrice,
      unitCost: toNumber(product.cost),
      lineSubtotal: round2(quantity * unitPrice),
    });
  }

  // Se suma sin redondear para no perder céntimos de los precios con IGV incluido.
  const totals = computeTotals(prepared.reduce((acc, item) => acc + item.quantity * item.unitPrice, 0));

  const [sale] = await tx
    .insert(sales)
    .values({
      number: null,
      customerName: input.customerName?.trim() || "Cliente varios",
      customerDoc: input.customerDoc?.trim() || null,
      userId: user.id,
      subtotal: String(totals.subtotal),
      igv: String(totals.igv),
      total: String(totals.total),
      method: input.method,
      status: "completada",
    })
    .returning();

  const number = `B001-${String(sale.id).padStart(6, "0")}`;
  await tx.update(sales).set({ number }).where(eq(sales.id, sale.id));

  for (const item of prepared) {
    await tx.insert(saleItems).values({
      saleId: sale.id,
      productId: item.product.id,
      quantity: item.quantity,
      unitPrice: String(round2(item.unitPrice)),
      lineSubtotal: String(item.lineSubtotal),
      unitCost: String(round4(item.unitCost)),
    });

    const newStock = item.product.stock - item.quantity;
    await tx
      .update(products)
      .set({ stock: newStock, updatedAt: new Date() })
      .where(eq(products.id, item.product.id));

    await tx.insert(kardexMovements).values({
      productId: item.product.id,
      kind: "salida",
      reason: `Venta ${number}`,
      quantity: item.quantity,
      balance: newStock,
      unitCost: String(round4(item.unitCost)),
      totalValue: String(round2(newStock * item.unitCost)),
      referenceType: "venta",
      referenceId: sale.id,
      userId: user.id,
    });
  }

  await tx.insert(cashMovements).values({
    kind: "ingreso",
    method: input.method,
    amount: String(totals.total),
    concept: `Cobro venta ${number}`,
    source: "venta",
    referenceId: sale.id,
    userId: user.id,
  });

  return { id: sale.id, number, total: totals.total };
}

export async function createSale(input: SaleInput, user: SessionUser): Promise<SaleDto> {
  const db = await getDb();
  const { id } = await db.transaction((tx) => registerSale(tx, input, user));
  return getSale(id);
}

export async function salesSummary(filters: SaleFilters = {}) {
  const db = await getDb();
  const { start, end } = rangeBounds(filters.from, filters.to);
  const [row] = await db
    .select({
      count: sql<number>`count(*)::int`,
      total: sql<string>`coalesce(sum(${sales.total}), 0)`,
      units: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::int`,
    })
    .from(sales)
    .leftJoin(saleItems, eq(saleItems.saleId, sales.id))
    .where(and(eq(sales.status, "completada"), gte(sales.createdAt, start), lte(sales.createdAt, end)));

  return { count: row?.count ?? 0, total: round2(toNumber(row?.total)), units: row?.units ?? 0 };
}
