/** Órdenes de compra: se piden al proveedor y suman stock conforme va llegando la mercadería. */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  products,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  productSuppliers,
} from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { badRequest, conflict, notFound } from "@/core/errors";
import { computeTotals, round2, round4, toNumber } from "@/core/money";
import type { PurchaseOrderAction, PurchaseOrderInput } from "@/schemas/commerce";
import type { PurchaseOrder } from "@/lib/store-types";
import { registerPurchase } from "./purchases.service";

export async function listPurchaseOrders(): Promise<PurchaseOrder[]> {
  const db = await getDb();
  const rows = await db
    .select({ order: purchaseOrders, supplierName: suppliers.name })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .orderBy(desc(purchaseOrders.id))
    .limit(100);
  if (rows.length === 0) return [];

  const items = await db
    .select({
      orderId: purchaseOrderItems.orderId,
      productId: purchaseOrderItems.productId,
      quantity: purchaseOrderItems.quantity,
      receivedQuantity: purchaseOrderItems.receivedQuantity,
      unitCost: purchaseOrderItems.unitCost,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
    })
    .from(purchaseOrderItems)
    .innerJoin(products, eq(products.id, purchaseOrderItems.productId))
    .where(inArray(purchaseOrderItems.orderId, rows.map((row) => row.order.id)))
    .orderBy(asc(purchaseOrderItems.id));

  return rows.map(({ order, supplierName }): PurchaseOrder => {
    const lines = items.filter((item) => item.orderId === order.id);
    // Las órdenes recibidas antes de registrar lo que llegó se recibieron completas.
    const beforeTracking = order.status === "recibida" && lines.every((item) => item.receivedQuantity === 0);
    return {
      id: order.id,
      number: order.number ?? "",
      supplierId: order.supplierId,
      supplierName,
      status: order.status,
      total: toNumber(order.total),
      createdAt: order.createdAt.toISOString(),
      receivedAt: order.receivedAt?.toISOString() ?? null,
      items: lines.map((item) => ({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        quantity: item.quantity,
        receivedQuantity: beforeTracking ? item.quantity : item.receivedQuantity,
        unitCost: toNumber(item.unitCost),
      })),
    };
  });
}

export async function createPurchaseOrder(input: PurchaseOrderInput, user: SessionUser) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [supplier] = await tx.select().from(suppliers).where(eq(suppliers.id, input.supplierId));
    if (!supplier) throw notFound("Proveedor no encontrado");
    if (!supplier.active) throw conflict("El proveedor está inactivo");

    const ids = [...new Set(input.items.map((item) => item.productId))];
    const found = await tx.select({ id: products.id }).from(products).where(inArray(products.id, ids));
    if (found.length !== ids.length) throw notFound("Uno de los productos ya no existe");
    const offered = await tx
      .select({ id: productSuppliers.productId })
      .from(productSuppliers)
      .where(and(eq(productSuppliers.supplierId, supplier.id), inArray(productSuppliers.productId, ids)));
    if (offered.length !== ids.length) throw conflict("Hay productos que este proveedor no ofrece");

    const totals = computeTotals(
      input.items.reduce((sum, item) => sum + round2(item.quantity * item.unitCost), 0),
    );
    const [order] = await tx
      .insert(purchaseOrders)
      .values({ supplierId: supplier.id, userId: user.id, total: String(totals.total) })
      .returning();
    const number = `OC-${String(order.id).padStart(6, "0")}`;
    await tx.update(purchaseOrders).set({ number }).where(eq(purchaseOrders.id, order.id));
    await tx.insert(purchaseOrderItems).values(
      input.items.map((item) => ({
        orderId: order.id,
        productId: item.productId,
        quantity: item.quantity,
        unitCost: String(round4(item.unitCost)),
      })),
    );
    return { id: order.id, number };
  });
}

/**
 * «recepcionar» suma al stock solo lo que llegó; lo demás queda pendiente, o la orden se cierra
 * si ya no va a llegar. «cerrar» descarta lo que falta y «anular» solo vale si no llegó nada.
 */
export async function updatePurchaseOrder(id: number, action: PurchaseOrderAction, user: SessionUser) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    // El bloqueo evita recibir dos veces la misma mercadería.
    const [order] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).for("update");
    if (!order) throw notFound("Orden no encontrada");
    if (order.status === "recibida" || order.status === "anulada") throw conflict(`La orden ya está ${order.status}`);

    if (action.action === "anular") {
      if (order.status === "parcial") throw conflict("Ya llegó mercadería de esta orden: ciérrala en vez de anularla");
      await tx.update(purchaseOrders).set({ status: "anulada" }).where(eq(purchaseOrders.id, id));
      return { id, status: "anulada" as const };
    }
    if (action.action === "cerrar") {
      if (order.status !== "parcial") throw conflict("Todavía no llegó nada: si ya no la esperas, anúlala");
      await tx.update(purchaseOrders).set({ status: "recibida" }).where(eq(purchaseOrders.id, id));
      return { id, status: "recibida" as const };
    }

    const lines = await tx
      .select()
      .from(purchaseOrderItems)
      .where(eq(purchaseOrderItems.orderId, id))
      .orderBy(asc(purchaseOrderItems.id));
    const arriving = new Map<number, number>();
    for (const item of action.items) arriving.set(item.productId, (arriving.get(item.productId) ?? 0) + item.quantity);

    const received: { productId: number; quantity: number; unitCost: number }[] = [];
    let missing = 0;
    for (const line of lines) {
      const pending = line.quantity - line.receivedQuantity;
      const left = arriving.get(line.productId) ?? 0;
      const take = Math.min(pending, left);
      arriving.set(line.productId, left - take);
      missing += pending - take;
      if (take === 0) continue;
      received.push({ productId: line.productId, quantity: take, unitCost: toNumber(line.unitCost) });
      await tx
        .update(purchaseOrderItems)
        .set({ receivedQuantity: line.receivedQuantity + take })
        .where(eq(purchaseOrderItems.id, line.id));
    }
    // Lo que sobra no estaba en la orden o supera lo pedido: se deshace todo.
    if ([...arriving.values()].some((left) => left > 0)) throw conflict("Marcaste más de lo que falta por llegar en esta orden");
    if (received.length === 0) throw badRequest("Marca al menos un producto que haya llegado");

    const purchaseId = await registerPurchase(
      tx,
      {
        supplierId: order.supplierId,
        documentType: action.documentType,
        documentNumber: action.documentNumber,
        method: action.method,
        items: received,
      },
      user,
    );
    const status = missing === 0 || action.closeRest ? ("recibida" as const) : ("parcial" as const);
    await tx.update(purchaseOrders).set({ status, purchaseId, receivedAt: new Date() }).where(eq(purchaseOrders.id, id));
    return { id, status, purchaseId };
  });
}
