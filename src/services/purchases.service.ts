import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { getDb, type Transaction } from "@/db/client";
import {
  cashMovements,
  kardexMovements,
  products,
  purchaseItems,
  purchases,
  suppliers,
  users,
} from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { conflict, notFound } from "@/core/errors";
import { computeTotals, round2, round4, toNumber, weightedAverageCost } from "@/core/money";
import { rangeBounds } from "@/core/dates";
import type { PurchaseInput } from "@/schemas/commerce";

export type PurchaseItemDto = {
  id: number;
  productId: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
  lineSubtotal: number;
};

export type PurchaseDto = {
  id: number;
  number: string | null;
  supplierId: number;
  supplierName: string;
  supplierRuc: string;
  documentType: string;
  documentNumber: string | null;
  userName: string;
  subtotal: number;
  igv: number;
  total: number;
  method: string;
  status: "registrada" | "anulada";
  createdAt: string;
  items: PurchaseItemDto[];
  totalUnits: number;
};

export type PurchaseFilters = {
  from?: string;
  to?: string;
  status?: "registrada" | "anulada";
  search?: string;
  limit?: number;
};

async function loadItems(purchaseIds: number[]): Promise<Map<number, PurchaseItemDto[]>> {
  const map = new Map<number, PurchaseItemDto[]>();
  if (purchaseIds.length === 0) return map;
  const db = await getDb();

  const rows = await db
    .select({
      id: purchaseItems.id,
      purchaseId: purchaseItems.purchaseId,
      productId: purchaseItems.productId,
      quantity: purchaseItems.quantity,
      unitCost: purchaseItems.unitCost,
      lineSubtotal: purchaseItems.lineSubtotal,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
    })
    .from(purchaseItems)
    .innerJoin(products, eq(products.id, purchaseItems.productId))
    .where(inArray(purchaseItems.purchaseId, purchaseIds))
    .orderBy(asc(purchaseItems.id));

  for (const row of rows) {
    const list = map.get(row.purchaseId) ?? [];
    list.push({
      id: row.id,
      productId: row.productId,
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      quantity: row.quantity,
      unitCost: toNumber(row.unitCost),
      lineSubtotal: toNumber(row.lineSubtotal),
    });
    map.set(row.purchaseId, list);
  }
  return map;
}

type PurchaseRow = {
  id: number;
  number: string | null;
  supplierId: number;
  documentType: string;
  documentNumber: string | null;
  subtotal: string;
  igv: string;
  total: string;
  method: string;
  status: "registrada" | "anulada";
  createdAt: Date;
  userName: string | null;
  supplierName: string | null;
  supplierRuc: string | null;
};

function toDto(row: PurchaseRow, items: PurchaseItemDto[]): PurchaseDto {
  return {
    id: row.id,
    number: row.number,
    supplierId: row.supplierId,
    supplierName: row.supplierName ?? "",
    supplierRuc: row.supplierRuc ?? "",
    documentType: row.documentType,
    documentNumber: row.documentNumber,
    userName: row.userName ?? "",
    subtotal: toNumber(row.subtotal),
    igv: toNumber(row.igv),
    total: toNumber(row.total),
    method: row.method,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    items,
    totalUnits: items.reduce((acc, item) => acc + item.quantity, 0),
  };
}

const baseColumns = {
  id: purchases.id,
  number: purchases.number,
  supplierId: purchases.supplierId,
  documentType: purchases.documentType,
  documentNumber: purchases.documentNumber,
  subtotal: purchases.subtotal,
  igv: purchases.igv,
  total: purchases.total,
  method: purchases.method,
  status: purchases.status,
  createdAt: purchases.createdAt,
  userName: users.name,
  supplierName: suppliers.name,
  supplierRuc: suppliers.ruc,
};

export async function listPurchases(filters: PurchaseFilters = {}) {
  const db = await getDb();
  const { start, end } = rangeBounds(filters.from, filters.to);
  const conditions = [gte(purchases.createdAt, start), lte(purchases.createdAt, end)];

  if (filters.status) conditions.push(eq(purchases.status, filters.status));
  if (filters.search) {
    const like = `%${filters.search}%`;
    conditions.push(
      or(
        ilike(purchases.number, like),
        ilike(purchases.documentNumber, like),
        ilike(suppliers.name, like),
      )!,
    );
  }

  const rows = await db
    .select(baseColumns)
    .from(purchases)
    .innerJoin(users, eq(users.id, purchases.userId))
    .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .where(and(...conditions))
    .orderBy(desc(purchases.id))
    .limit(filters.limit ?? 100);

  const itemsByPurchase = await loadItems(rows.map((row) => row.id));
  return rows.map((row) => toDto(row, itemsByPurchase.get(row.id) ?? []));
}

export async function getPurchase(id: number): Promise<PurchaseDto> {
  const db = await getDb();
  const [row] = await db
    .select(baseColumns)
    .from(purchases)
    .innerJoin(users, eq(users.id, purchases.userId))
    .innerJoin(suppliers, eq(suppliers.id, purchases.supplierId))
    .where(eq(purchases.id, id));

  if (!row) throw notFound("Compra no encontrada");
  const itemsByPurchase = await loadItems([id]);
  return toDto(row, itemsByPurchase.get(id) ?? []);
}

/** Suma stock, actualiza el costo promedio y registra el egreso dentro de una transacción. */
export async function registerPurchase(tx: Transaction, input: PurchaseInput, user: SessionUser): Promise<number> {
  const [supplier] = await tx.select().from(suppliers).where(eq(suppliers.id, input.supplierId));
  if (!supplier) throw notFound("Proveedor no encontrado");
  if (!supplier.active) throw conflict("El proveedor está inactivo");

  const quantities = new Map<number, { quantity: number; unitCost: number }>();
  for (const item of input.items) {
    const current = quantities.get(item.productId);
    if (current) {
      const totalQty = current.quantity + item.quantity;
      current.unitCost = round4(
        (current.quantity * current.unitCost + item.quantity * item.unitCost) / totalQty,
      );
      current.quantity = totalQty;
    } else {
      quantities.set(item.productId, { quantity: item.quantity, unitCost: item.unitCost });
    }
  }

  const rows = await tx
    .select()
    .from(products)
    .where(inArray(products.id, [...quantities.keys()]))
    .for("update");

  const byId = new Map(rows.map((row) => [row.id, row]));
  const prepared = [...quantities.entries()].map(([productId, data]) => {
    const product = byId.get(productId);
    if (!product) throw notFound(`El producto ${productId} no existe`);
    return {
      product,
      quantity: data.quantity,
      unitCost: round4(data.unitCost),
      lineSubtotal: round2(data.quantity * data.unitCost),
    };
  });

  const totals = computeTotals(prepared.reduce((acc, item) => acc + item.lineSubtotal, 0));

  const [purchase] = await tx
    .insert(purchases)
    .values({
      number: null,
      supplierId: supplier.id,
      userId: user.id,
      documentType: input.documentType,
      documentNumber: input.documentNumber?.trim() || null,
      subtotal: String(totals.subtotal),
      igv: String(totals.igv),
      total: String(totals.total),
      method: input.method,
      status: "registrada",
    })
    .returning();

  const number = `F001-${String(purchase.id).padStart(6, "0")}`;
  await tx.update(purchases).set({ number }).where(eq(purchases.id, purchase.id));

  for (const item of prepared) {
    await tx.insert(purchaseItems).values({
      purchaseId: purchase.id,
      productId: item.product.id,
      quantity: item.quantity,
      unitCost: String(item.unitCost),
      lineSubtotal: String(item.lineSubtotal),
    });

    const newStock = item.product.stock + item.quantity;
    const newCost = weightedAverageCost(
      item.product.stock,
      toNumber(item.product.cost),
      item.quantity,
      item.unitCost,
    );

    await tx
      .update(products)
      .set({ stock: newStock, cost: String(newCost), updatedAt: new Date() })
      .where(eq(products.id, item.product.id));

    await tx.insert(kardexMovements).values({
      productId: item.product.id,
      kind: "entrada",
      reason: `Compra ${number}`,
      quantity: item.quantity,
      balance: newStock,
      unitCost: String(newCost),
      totalValue: String(round2(newStock * newCost)),
      referenceType: "compra",
      referenceId: purchase.id,
      userId: user.id,
    });
  }

  await tx.insert(cashMovements).values({
    kind: "egreso",
    method: input.method,
    amount: String(totals.total),
    concept: `Pago compra ${number}`,
    source: "compra",
    referenceId: purchase.id,
    userId: user.id,
  });

  return purchase.id;
}

/**
 * Registra una compra: ingresa stock, recalcula el costo promedio ponderado
 * y deja el egreso de caja, todo dentro de una transacción.
 */
export async function createPurchase(input: PurchaseInput, user: SessionUser): Promise<PurchaseDto> {
  const db = await getDb();

  const purchaseId = await db.transaction((tx) => registerPurchase(tx, input, user));
  return getPurchase(purchaseId);
}

export async function purchasesSummary(filters: PurchaseFilters = {}) {
  const db = await getDb();
  const { start, end } = rangeBounds(filters.from, filters.to);
  const [row] = await db
    .select({
      count: sql<number>`count(*)::int`,
      total: sql<string>`coalesce(sum(${purchases.total}), 0)`,
    })
    .from(purchases)
    .where(
      and(
        eq(purchases.status, "registrada"),
        gte(purchases.createdAt, start),
        lte(purchases.createdAt, end),
      ),
    );

  return { count: row?.count ?? 0, total: round2(toNumber(row?.total)) };
}
