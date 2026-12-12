/** Órdenes de compra: se piden al proveedor y suman stock al recibirlas. */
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
import { conflict, notFound } from "@/core/errors";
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
      unitCost: purchaseOrderItems.unitCost,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
    })
    .from(purchaseOrderItems)
    .innerJoin(products, eq(products.id, purchaseOrderItems.productId))
    .where(inArray(purchaseOrderItems.orderId, rows.map((row) => row.order.id)))
    .orderBy(asc(purchaseOrderItems.id));

  return rows.map(({ order, supplierName }) => ({
    id: order.id,
    number: order.number ?? "",
    supplierId: order.supplierId,
    supplierName,
    status: order.status,
    total: toNumber(order.total),
    createdAt: order.createdAt.toISOString(),
    receivedAt: order.receivedAt?.toISOString() ?? null,
    items: items
      .filter((item) => item.orderId === order.id)
      .map((item) => ({
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        quantity: item.quantity,
        unitCost: toNumber(item.unitCost),
      })),
  }));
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

export async function updatePurchaseOrder(id: number, action: PurchaseOrderAction, user: SessionUser) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    // El bloqueo evita recibir dos veces la misma mercadería.
    const [order] = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).for("update");
    if (!order) throw notFound("Orden no encontrada");
    if (order.status !== "pendiente") throw conflict(`La orden ya está ${order.status}`);

    if (action.action === "anular") {
      await tx.update(purchaseOrders).set({ status: "anulada" }).where(eq(purchaseOrders.id, id));
      return { id, status: "anulada" as const };
    }

    const items = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.orderId, id));
    const purchaseId = await registerPurchase(
      tx,
      {
        supplierId: order.supplierId,
        documentType: action.documentType,
        documentNumber: action.documentNumber,
        method: action.method,
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          unitCost: toNumber(item.unitCost),
        })),
      },
      user,
    );
    await tx
      .update(purchaseOrders)
      .set({ status: "recibida", purchaseId, receivedAt: new Date() })
      .where(eq(purchaseOrders.id, id));
    return { id, status: "recibida" as const };
  });
}
