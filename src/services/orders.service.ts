/** Ciclo de un pedido en línea: creación pública, seguimiento y gestión. */
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray } from "drizzle-orm";
import { getDb, type Transaction } from "@/db/client";
import {
  cashMovements,
  onlineOrderItems,
  onlineOrders,
  orderVouchers,
  productListings,
  products,
  sales,
} from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { AppError, badRequest, conflict, notFound } from "@/core/errors";
import { resolveUnitPrice } from "@/core/list-price";
import { round2, toNumber } from "@/core/money";
import {
  ACTION_RESULT,
  PAYMENT_LABELS,
  allowedActions,
  orderNumber,
  priceOrder,
  priceWithIgv,
  type OrderStatus,
} from "@/core/store";
import type { OrderActionInput, OrderCreateInput } from "@/schemas/store";
import type { AdminOrder, OrderItem, OrderReceipt, PublicOrder } from "@/lib/store-types";
import { registerSale } from "./sales.service";
import { findPromotion, getSettings, reservedByProduct } from "./store.service";

/** Pedidos sin atender que puede acumular un mismo celular. */
const MAX_PENDING_PER_PHONE = 3;
/** Pedidos sin atender en total: cada uno puede traer una foto y la base gratuita es pequeña. */
const MAX_PENDING_TOTAL = 60;
/** Freno global contra envíos automatizados: pedidos en 10 minutos. */
const MAX_ORDERS_PER_WINDOW = 30;
const WINDOW_MS = 10 * 60 * 1000;

export async function createOrder(input: OrderCreateInput): Promise<OrderReceipt> {
  const db = await getDb();

  return db.transaction(async (tx) => {
    const settings = await getSettings(tx);
    if (!settings.enabled) throw conflict("La tienda no está recibiendo pedidos en este momento");
    if (input.deliveryType === "delivery" && !settings.deliveryEnabled) {
      throw badRequest("Por ahora no hay delivery: elige recojo en tienda");
    }
    const accepted = {
      yape: Boolean(settings.yapeNumber),
      plin: Boolean(settings.plinNumber),
      transferencia: Boolean(settings.bankAccount),
      contraentrega: settings.codEnabled,
    };
    if (!accepted[input.paymentMethod]) throw badRequest("Ese método de pago no está disponible");

    const [pending] = await tx
      .select({ total: count() })
      .from(onlineOrders)
      .where(and(eq(onlineOrders.customerPhone, input.customerPhone), eq(onlineOrders.status, "nuevo")));
    if ((pending?.total ?? 0) >= MAX_PENDING_PER_PHONE) {
      throw conflict("Ya tienes pedidos por confirmar. Escríbenos antes de hacer otro.");
    }
    const [unattended] = await tx
      .select({ total: count() })
      .from(onlineOrders)
      .where(eq(onlineOrders.status, "nuevo"));
    if ((unattended?.total ?? 0) >= MAX_PENDING_TOTAL) {
      throw new AppError(429, "Tenemos muchos pedidos por confirmar. Escríbenos por WhatsApp.", "demasiadas_solicitudes");
    }
    const [recent] = await tx
      .select({ total: count() })
      .from(onlineOrders)
      .where(gte(onlineOrders.createdAt, new Date(Date.now() - WINDOW_MS)));
    if ((recent?.total ?? 0) >= MAX_ORDERS_PER_WINDOW) {
      throw new AppError(429, "Hay demasiados pedidos en este momento. Prueba en unos minutos.", "demasiadas_solicitudes");
    }

    const quantities = new Map<number, number>();
    for (const item of input.items) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    }
    const ids = [...quantities.keys()];

    // El bloqueo de filas evita que dos pedidos reserven la misma unidad.
    const rows = await tx
      .select()
      .from(products)
      .where(inArray(products.id, ids))
      .orderBy(asc(products.id))
      .for("update");
    const listings = await tx
      .select()
      .from(productListings)
      .where(inArray(productListings.productId, ids));
    const listingById = new Map(listings.map((row) => [row.productId, row]));
    const reserved = await reservedByProduct(tx);
    const byId = new Map(rows.map((row) => [row.id, row]));

    const lines = [...quantities].map(([productId, quantity]) => {
      const product = byId.get(productId);
      if (!product || !product.active || listingById.get(productId)?.hidden || toNumber(product.price) <= 0) {
        throw conflict("Un producto de tu carrito ya no está disponible", { productId });
      }
      const available = Math.max(product.stock - (reserved.get(productId) ?? 0), 0);
      if (quantity > available) {
        throw conflict(
          available === 0 ? `${product.name} se agotó` : `Solo quedan ${available} de ${product.name}`,
          { productId, available },
        );
      }
      const listing = listingById.get(productId);
      const minimum = listing?.minQuantity ?? 1;
      if (quantity < minimum) {
        throw badRequest(`${product.name} se vende desde ${minimum} ${product.unit.toLowerCase()}`, { productId, minimum });
      }
      const price = resolveUnitPrice(toNumber(product.price), listing);
      return {
        productId,
        quantity,
        netPrice: price.net,
        boxQuantity: price.boxQuantity,
        boxNetPrice: price.boxNet,
        product,
      };
    });

    const promo = input.promoCode
      ? await findPromotion(input.promoCode, input.customerPhone, tx)
      : null;
    const pricing = priceOrder(lines, {
      deliveryType: input.deliveryType,
      deliveryFee: settings.deliveryFee,
      freeDeliveryFrom: settings.freeDeliveryFrom,
      percent: promo?.percent,
    });
    if (promo && round2(pricing.itemsTotal + pricing.discount) < promo.minTotal) {
      throw badRequest(`El código ${promo.code} aplica en compras desde S/ ${promo.minTotal.toFixed(2)}`);
    }

    const cashTendered =
      input.paymentMethod === "contraentrega" ? input.cashTendered : undefined;
    if (cashTendered !== undefined && cashTendered < pricing.total) {
      throw badRequest(`El monto con el que pagarás debe cubrir el total (S/ ${pricing.total.toFixed(2)})`);
    }

    const token = randomBytes(18).toString("base64url");
    const [order] = await tx
      .insert(onlineOrders)
      .values({
        token,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        customerEmail: input.customerEmail || null,
        customerDoc: input.customerDoc || null,
        receiptType: input.receiptType,
        receiptChannel: input.receiptChannel,
        deliveryType: input.deliveryType,
        address: input.deliveryType === "delivery" ? input.address : null,
        reference: input.deliveryType === "delivery" ? input.reference || null : null,
        paymentMethod: input.paymentMethod,
        paymentRef: input.paymentRef || null,
        cashTendered: cashTendered === undefined ? null : String(round2(cashTendered)),
        notes: input.notes || null,
        subtotal: String(pricing.subtotal),
        igv: String(pricing.igv),
        itemsTotal: String(pricing.itemsTotal),
        discount: String(pricing.discount),
        deliveryFee: String(pricing.deliveryFee),
        total: String(pricing.total),
        promoCode: promo?.code ?? null,
      })
      .returning();

    for (const line of pricing.lines) {
      const product = byId.get(line.productId)!;
      await tx.insert(onlineOrderItems).values({
        orderId: order.id,
        productId: line.productId,
        name: product.name,
        unit: product.unit,
        quantity: line.quantity,
        unitPrice: String(line.unitPrice),
        lineSubtotal: String(line.lineSubtotal),
      });
    }

    if (input.voucher && input.paymentMethod !== "contraentrega") {
      await tx.insert(orderVouchers).values({ orderId: order.id, dataUrl: input.voucher });
    }

    return { token, number: orderNumber(order.id), total: pricing.total };
  });
}

type OrderRow = typeof onlineOrders.$inferSelect;

async function loadItems(orderIds: number[]): Promise<Map<number, OrderItem[]>> {
  const map = new Map<number, OrderItem[]>();
  if (orderIds.length === 0) return map;
  const db = await getDb();
  const rows = await db
    .select()
    .from(onlineOrderItems)
    .where(inArray(onlineOrderItems.orderId, orderIds))
    .orderBy(asc(onlineOrderItems.id));

  for (const row of rows) {
    const list = map.get(row.orderId) ?? [];
    list.push({
      productId: row.productId,
      name: row.name,
      unit: row.unit,
      quantity: row.quantity,
      amount: priceWithIgv(toNumber(row.unitPrice) * row.quantity),
    });
    map.set(row.orderId, list);
  }
  return map;
}

const iso = (value: Date | null) => value?.toISOString() ?? null;

function baseOrder(row: OrderRow, items: OrderItem[], saleNumber: string | null) {
  return {
    number: orderNumber(row.id),
    status: row.status,
    customerName: row.customerName,
    customerDoc: row.customerDoc,
    receiptType: row.receiptType,
    deliveryType: row.deliveryType,
    paymentMethod: row.paymentMethod,
    items,
    itemsTotal: toNumber(row.itemsTotal),
    igv: toNumber(row.igv),
    discount: toNumber(row.discount),
    deliveryFee: toNumber(row.deliveryFee),
    total: toNumber(row.total),
    cashTendered: row.cashTendered === null ? null : toNumber(row.cashTendered),
    saleNumber,
    createdAt: row.createdAt.toISOString(),
    confirmedAt: iso(row.confirmedAt),
    preparedAt: iso(row.preparedAt),
    dispatchedAt: iso(row.dispatchedAt),
    deliveredAt: iso(row.deliveredAt),
    cancelledAt: iso(row.cancelledAt),
    cancelReason: row.cancelReason,
  };
}

/** Vista del cliente. El enlace (token aleatorio) es su credencial. */
export async function getPublicOrder(token: string): Promise<PublicOrder> {
  const missing = () => notFound("No encontramos ese pedido. Revisa el enlace.");
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw missing();

  const db = await getDb();
  const [row] = await db
    .select({ order: onlineOrders, saleNumber: sales.number })
    .from(onlineOrders)
    .leftJoin(sales, eq(sales.id, onlineOrders.saleId))
    .where(eq(onlineOrders.token, token));
  if (!row) throw missing();

  const items = await loadItems([row.order.id]);
  const settings = await getSettings(db);
  return {
    ...baseOrder(row.order, items.get(row.order.id) ?? [], row.saleNumber),
    store: {
      storeName: settings.storeName,
      whatsapp: settings.whatsapp,
      pickupAddress: settings.pickupAddress,
    },
  };
}

export async function listOrders(statuses?: OrderStatus[]): Promise<AdminOrder[]> {
  const db = await getDb();
  const rows = await db
    .select({ order: onlineOrders, saleNumber: sales.number, voucherId: orderVouchers.orderId })
    .from(onlineOrders)
    .leftJoin(sales, eq(sales.id, onlineOrders.saleId))
    .leftJoin(orderVouchers, eq(orderVouchers.orderId, onlineOrders.id))
    .where(statuses?.length ? inArray(onlineOrders.status, statuses) : undefined)
    .orderBy(desc(onlineOrders.id))
    .limit(150);

  const items = await loadItems(rows.map((row) => row.order.id));
  return rows.map(({ order, saleNumber, voucherId }) => ({
    ...baseOrder(order, items.get(order.id) ?? [], saleNumber),
    id: order.id,
    token: order.token,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    receiptChannel: order.receiptChannel,
    address: order.address,
    reference: order.reference,
    paymentRef: order.paymentRef,
    notes: order.notes,
    promoCode: order.promoCode,
    hasVoucher: voucherId !== null,
  }));
}

export async function getVoucher(orderId: number): Promise<{ dataUrl: string }> {
  const db = await getDb();
  const [row] = await db.select().from(orderVouchers).where(eq(orderVouchers.orderId, orderId));
  if (!row) throw notFound("Este pedido no tiene constancia adjunta");
  return { dataUrl: row.dataUrl };
}

/** Convierte el pedido en venta: stock, Kardex, caja y el delivery aparte. */
async function chargeOrder(
  tx: Transaction,
  order: OrderRow,
  collectedWith: "efectivo" | "yape",
  user: SessionUser,
): Promise<number> {
  const items = await tx
    .select()
    .from(onlineOrderItems)
    .where(eq(onlineOrderItems.orderId, order.id));

  // La caja registra Yape y Plin juntos.
  const method =
    order.paymentMethod === "contraentrega"
      ? collectedWith
      : order.paymentMethod === "transferencia"
        ? "transferencia"
        : "yape";

  const sale = await registerSale(
    tx,
    {
      customerName: order.customerName,
      customerDoc: order.customerDoc,
      method,
      items: items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: toNumber(item.unitPrice),
      })),
    },
    user,
  );

  const fee = toNumber(order.deliveryFee);
  if (fee > 0) {
    await tx.insert(cashMovements).values({
      kind: "ingreso",
      method,
      amount: String(fee),
      concept: `Delivery pedido ${orderNumber(order.id)} (${PAYMENT_LABELS[order.paymentMethod]})`,
      source: "venta",
      referenceId: sale.id,
      userId: user.id,
    });
  }
  return sale.id;
}

export async function actOnOrder(
  id: number,
  input: OrderActionInput,
  user: SessionUser,
): Promise<void> {
  const db = await getDb();

  await db.transaction(async (tx) => {
    // Bloquear la fila impide que dos personas cobren el mismo pedido.
    const [order] = await tx.select().from(onlineOrders).where(eq(onlineOrders.id, id)).for("update");
    if (!order) throw notFound("Pedido no encontrado");
    if (!allowedActions(order.status, order.deliveryType).includes(input.action)) {
      throw conflict("El pedido ya cambió de estado. Actualiza la lista.");
    }

    let saleId = order.saleId;
    const paysNow =
      (input.action === "confirmar" && order.paymentMethod !== "contraentrega") ||
      (input.action === "entregar" && saleId === null);
    if (paysNow) saleId = await chargeOrder(tx, order, input.collectedWith, user);

    if (input.action === "cancelar") {
      if (input.reason.length < 4) throw badRequest("Escribe el motivo de la cancelación");
      if (saleId !== null) {
        const [sale] = await tx.select().from(sales).where(eq(sales.id, saleId));
        if (sale && sale.status !== "anulada") {
          throw conflict(
            `Este pedido ya se cobró. Registra primero la devolución de la venta ${sale.number}.`,
          );
        }
      }
    }

    const now = new Date();
    await tx
      .update(onlineOrders)
      .set({
        status: ACTION_RESULT[input.action],
        saleId,
        ...(input.action === "confirmar" ? { confirmedAt: now } : {}),
        ...(input.action === "preparar" ? { preparedAt: now } : {}),
        ...(input.action === "despachar" ? { dispatchedAt: now } : {}),
        ...(input.action === "entregar" ? { deliveredAt: now } : {}),
        ...(input.action === "cancelar" ? { cancelledAt: now, cancelReason: input.reason } : {}),
      })
      .where(eq(onlineOrders.id, id));
  });
}
