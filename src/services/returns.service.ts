import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb, type Transaction } from "@/db/client";
import {
  cashMovements,
  kardexMovements,
  products,
  purchaseItems,
  purchases,
  returnItems,
  returns,
  saleItems,
  sales,
  users,
} from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { conflict, notFound } from "@/core/errors";
import { computeTotals, round2, round4, toNumber, weightedAverageCost } from "@/core/money";
import { rangeBounds } from "@/core/dates";
import type { ReturnInput } from "@/schemas/commerce";

export type ReturnItemDto = {
  id: number;
  productId: number;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
};

export type ReturnDto = {
  id: number;
  number: string | null;
  type: "venta" | "compra";
  referenceId: number;
  referenceNumber: string | null;
  reason: string;
  total: number;
  userName: string;
  createdAt: string;
  items: ReturnItemDto[];
};

export type ReturnFilters = {
  from?: string;
  to?: string;
  type?: "venta" | "compra";
  limit?: number;
};

const returnColumns = {
  id: returns.id,
  number: returns.number,
  type: returns.type,
  referenceId: returns.referenceId,
  reason: returns.reason,
  total: returns.total,
  createdAt: returns.createdAt,
  userName: users.name,
};

async function loadReturnItems(returnIds: number[]): Promise<Map<number, ReturnItemDto[]>> {
  const map = new Map<number, ReturnItemDto[]>();
  if (returnIds.length === 0) return map;
  const db = await getDb();

  const rows = await db
    .select({
      id: returnItems.id,
      returnId: returnItems.returnId,
      productId: returnItems.productId,
      quantity: returnItems.quantity,
      unitPrice: returnItems.unitPrice,
      lineSubtotal: returnItems.lineSubtotal,
      sku: products.sku,
      name: products.name,
    })
    .from(returnItems)
    .innerJoin(products, eq(products.id, returnItems.productId))
    .where(inArray(returnItems.returnId, returnIds))
    .orderBy(asc(returnItems.id));

  for (const row of rows) {
    const list = map.get(row.returnId) ?? [];
    list.push({
      id: row.id,
      productId: row.productId,
      sku: row.sku,
      name: row.name,
      quantity: row.quantity,
      unitPrice: toNumber(row.unitPrice),
      lineSubtotal: toNumber(row.lineSubtotal),
    });
    map.set(row.returnId, list);
  }
  return map;
}

export async function listReturns(filters: ReturnFilters = {}): Promise<ReturnDto[]> {
  const db = await getDb();
  const { start, end } = rangeBounds(filters.from, filters.to);
  const conditions = [gte(returns.createdAt, start), lte(returns.createdAt, end)];
  if (filters.type) conditions.push(eq(returns.type, filters.type));

  const rows = await db
    .select(returnColumns)
    .from(returns)
    .innerJoin(users, eq(users.id, returns.userId))
    .where(and(...conditions))
    .orderBy(desc(returns.id))
    .limit(filters.limit ?? 100);

  const itemsByReturn = await loadReturnItems(rows.map((row) => row.id));
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    type: row.type,
    referenceId: row.referenceId,
    referenceNumber: null,
    reason: row.reason,
    total: toNumber(row.total),
    userName: row.userName,
    createdAt: row.createdAt.toISOString(),
    items: itemsByReturn.get(row.id) ?? [],
  }));
}

async function returnedQuantities(
  tx: Transaction,
  type: "venta" | "compra",
  referenceId: number,
): Promise<Map<number, number>> {
  const rows = await tx
    .select({
      productId: returnItems.productId,
      quantity: sql<number>`coalesce(sum(${returnItems.quantity}), 0)::int`,
    })
    .from(returnItems)
    .innerJoin(returns, eq(returns.id, returnItems.returnId))
    .where(and(eq(returns.type, type), eq(returns.referenceId, referenceId)))
    .groupBy(returnItems.productId);

  return new Map(rows.map((row) => [row.productId, row.quantity]));
}

/**
 * Devolución con traza: revierte una venta (reingresa stock y egresa caja)
 * o una compra (retira stock y reembolsa caja). Si se devuelve todo el
 * documento, el comprobante pasa a estado anulado.
 */
export async function createReturn(input: ReturnInput, user: SessionUser): Promise<ReturnDto> {
  // Consolida líneas repetidas para que una misma devolución no valide dos
  // veces contra el mismo saldo pendiente ni duplique el stock reingresado.
  const requestedQuantities = new Map<number, number>();
  for (const item of input.items) {
    const quantity = (requestedQuantities.get(item.productId) ?? 0) + item.quantity;
    if (quantity > 100_000) {
      throw conflict("La cantidad acumulada por producto supera el máximo permitido");
    }
    requestedQuantities.set(item.productId, quantity);
  }
  const requestedItems = [...requestedQuantities.entries()].map(([productId, quantity]) => ({
    productId,
    quantity,
  }));

  const db = await getDb();

  const returnId = await db.transaction(async (tx) => {
    if (input.type === "venta") {
      const [sale] = await tx.select().from(sales).where(eq(sales.id, input.referenceId));
      if (!sale) throw notFound("La venta a devolver no existe");
      if (sale.status === "anulada") throw conflict("La venta ya está anulada");

      const sold = await tx
        .select()
        .from(saleItems)
        .where(eq(saleItems.saleId, sale.id))
        .for("update");
      const soldByProduct = new Map(sold.map((item) => [item.productId, item]));
      const alreadyReturned = await returnedQuantities(tx, "venta", sale.id);

      const prepared = requestedItems.map((item) => {
        const soldItem = soldByProduct.get(item.productId);
        if (!soldItem) throw conflict(`El producto ${item.productId} no pertenece a la venta`);
        const available = soldItem.quantity - (alreadyReturned.get(item.productId) ?? 0);
        if (item.quantity > available) {
          throw conflict(
            `Solo puedes devolver ${available} unidad(es) del producto ${item.productId}`,
            { productId: item.productId, available },
          );
        }
        return {
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: toNumber(soldItem.unitPrice),
          unitCost: toNumber(soldItem.unitCost),
          // Proporcional a lo vendido: el unitario guardado está redondeado a céntimos.
          lineSubtotal: round2((toNumber(soldItem.lineSubtotal) * item.quantity) / soldItem.quantity),
          soldQuantity: soldItem.quantity,
        };
      });

      const totals = computeTotals(prepared.reduce((acc, item) => acc + item.lineSubtotal, 0));
      // Al completar la devolución de todo, se reembolsa exactamente lo que falta
      // de lo cobrado (los precios con IGV incluido no dan céntimos exactos por línea).
      const completesSale = sold.every((item) => {
        const now = requestedQuantities.get(item.productId) ?? 0;
        return (alreadyReturned.get(item.productId) ?? 0) + now >= item.quantity;
      });
      const [previous] = await tx
        .select({ total: sql<string>`coalesce(sum(${returns.total}), 0)` })
        .from(returns)
        .where(and(eq(returns.type, "venta"), eq(returns.referenceId, sale.id)));
      const remaining = round2(toNumber(sale.total) - toNumber(previous?.total));
      totals.total = completesSale ? remaining : Math.min(totals.total, remaining);

      const [created] = await tx
        .insert(returns)
        .values({
          number: null,
          type: "venta",
          referenceId: sale.id,
          referenceNumber: sale.number,
          reason: input.reason,
          total: String(totals.total),
          userId: user.id,
        })
        .returning();

      const number = `D001-${String(created.id).padStart(6, "0")}`;
      await tx.update(returns).set({ number }).where(eq(returns.id, created.id));

      const productRows = await tx
        .select()
        .from(products)
        .where(inArray(products.id, prepared.map((item) => item.productId)))
        .for("update");
      const byId = new Map(productRows.map((row) => [row.id, row]));

      for (const item of prepared) {
        const product = byId.get(item.productId);
        if (!product) throw notFound(`El producto ${item.productId} no existe`);

        await tx.insert(returnItems).values({
          returnId: created.id,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: String(round2(item.unitPrice)),
          lineSubtotal: String(item.lineSubtotal),
        });

        const newStock = product.stock + item.quantity;
        const newCost = weightedAverageCost(
          product.stock,
          toNumber(product.cost),
          item.quantity,
          item.unitCost,
        );
        await tx
          .update(products)
          .set({ stock: newStock, cost: String(newCost), updatedAt: new Date() })
          .where(eq(products.id, product.id));

        await tx.insert(kardexMovements).values({
          productId: product.id,
          kind: "entrada",
          reason: `Devolución ${number} (venta ${sale.number})`,
          quantity: item.quantity,
          balance: newStock,
          unitCost: String(round4(newCost)),
          totalValue: String(round2(newStock * newCost)),
          referenceType: "devolucion",
          referenceId: created.id,
          userId: user.id,
        });
      }

      await tx.insert(cashMovements).values({
        kind: "egreso",
        method: input.method,
        amount: String(totals.total),
        concept: `Devolución ${number} de venta ${sale.number}`,
        source: "devolucion",
        referenceId: created.id,
        userId: user.id,
      });

      const fullyReturned = sold.every(
        (item) =>
          (alreadyReturned.get(item.productId) ?? 0) +
            (prepared.find((prep) => prep.productId === item.productId)?.quantity ?? 0) >=
          item.quantity,
      );
      if (fullyReturned) {
        await tx.update(sales).set({ status: "anulada" }).where(eq(sales.id, sale.id));
      }

      return created.id;
    }

    // Devolución de compra al proveedor
    const [purchase] = await tx.select().from(purchases).where(eq(purchases.id, input.referenceId));
    if (!purchase) throw notFound("La compra a devolver no existe");
    if (purchase.status === "anulada") throw conflict("La compra ya está anulada");

    const bought = await tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchase.id))
      .for("update");
    const boughtByProduct = new Map(bought.map((item) => [item.productId, item]));
    const alreadyReturned = await returnedQuantities(tx, "compra", purchase.id);

    const prepared = requestedItems.map((item) => {
      const boughtItem = boughtByProduct.get(item.productId);
      if (!boughtItem) throw conflict(`El producto ${item.productId} no pertenece a la compra`);
      const available = boughtItem.quantity - (alreadyReturned.get(item.productId) ?? 0);
      if (item.quantity > available) {
        throw conflict(
          `Solo puedes devolver ${available} unidad(es) del producto ${item.productId}`,
          { productId: item.productId, available },
        );
      }
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitCost: toNumber(boughtItem.unitCost),
        lineSubtotal: round2(item.quantity * toNumber(boughtItem.unitCost)),
        boughtQuantity: boughtItem.quantity,
      };
    });

    const totals = computeTotals(prepared.reduce((acc, item) => acc + item.lineSubtotal, 0));

    const [created] = await tx
      .insert(returns)
      .values({
        number: null,
        type: "compra",
        referenceId: purchase.id,
        referenceNumber: purchase.number,
        reason: input.reason,
        total: String(totals.total),
        userId: user.id,
      })
      .returning();

    const number = `D001-${String(created.id).padStart(6, "0")}`;
    await tx.update(returns).set({ number }).where(eq(returns.id, created.id));

    const productRows = await tx
      .select()
      .from(products)
      .where(inArray(products.id, prepared.map((item) => item.productId)))
      .for("update");
    const byId = new Map(productRows.map((row) => [row.id, row]));

    for (const item of prepared) {
      const product = byId.get(item.productId);
      if (!product) throw notFound(`El producto ${item.productId} no existe`);
      if (item.quantity > product.stock) {
        throw conflict(
          `No hay stock suficiente para devolver ${item.quantity} unidad(es): disponible ${product.stock}`,
          { productId: item.productId, available: product.stock },
        );
      }

      await tx.insert(returnItems).values({
        returnId: created.id,
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: String(round4(item.unitCost)),
        lineSubtotal: String(item.lineSubtotal),
      });

      const newStock = product.stock - item.quantity;
      // El reembolso usa el costo original de la compra; la salida del
      // inventario se valoriza al costo promedio vigente del almacén.
      const currentCost = round4(toNumber(product.cost));
      await tx
        .update(products)
        .set({ stock: newStock, updatedAt: new Date() })
        .where(eq(products.id, product.id));

      await tx.insert(kardexMovements).values({
        productId: product.id,
        kind: "salida",
        reason: `Devolución ${number} (compra ${purchase.number})`,
        quantity: item.quantity,
        balance: newStock,
        unitCost: String(currentCost),
        totalValue: String(round2(newStock * currentCost)),
        referenceType: "devolucion",
        referenceId: created.id,
        userId: user.id,
      });
    }

    await tx.insert(cashMovements).values({
      kind: "ingreso",
      method: input.method,
      amount: String(totals.total),
      concept: `Reembolso ${number} de compra ${purchase.number}`,
      source: "devolucion",
      referenceId: created.id,
      userId: user.id,
    });

    const fullyReturned = bought.every(
      (item) =>
        (alreadyReturned.get(item.productId) ?? 0) +
          (prepared.find((prep) => prep.productId === item.productId)?.quantity ?? 0) >=
        item.quantity,
    );
    if (fullyReturned) {
      await tx.update(purchases).set({ status: "anulada" }).where(eq(purchases.id, purchase.id));
    }

    return created.id;
  });

  const [row] = await getDb().then((db) =>
    db
      .select(returnColumns)
      .from(returns)
      .innerJoin(users, eq(users.id, returns.userId))
      .where(eq(returns.id, returnId)),
  );
  const items = await loadReturnItems([returnId]);
  if (!row) throw notFound("La devolución no se encontró después de registrarla");
  const [reference] = await (await getDb())
    .select({ number: row.type === "venta" ? sales.number : purchases.number })
    .from(row.type === "venta" ? sales : purchases)
    .where(eq(row.type === "venta" ? sales.id : purchases.id, row.referenceId));

  return {
    id: row.id,
    number: row.number,
    type: row.type,
    referenceId: row.referenceId,
    referenceNumber: reference?.number ?? null,
    reason: row.reason,
    total: toNumber(row.total),
    userName: row.userName,
    createdAt: row.createdAt.toISOString(),
    items: items.get(returnId) ?? [],
  };
}
