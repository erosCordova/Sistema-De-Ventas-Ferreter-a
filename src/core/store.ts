/**
 * Reglas puras de la tienda en línea. Las usan el servidor y el navegador,
 * así el total que ve el cliente es el mismo que se cobra.
 */
import { netAt } from "./list-price";
import { computeTotals, round2, round6 } from "./money";

export const ORDER_STATUSES = [
  "nuevo",
  "confirmado",
  "preparado",
  "en_camino",
  "entregado",
  "cancelado",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Estados en los que un pedido todavía puede reservar mercadería. */
export const OPEN_STATUSES: OrderStatus[] = ["nuevo", "confirmado", "preparado", "en_camino"];

export const ORDER_PAYMENTS = ["yape", "plin", "transferencia", "contraentrega"] as const;
export type OrderPayment = (typeof ORDER_PAYMENTS)[number];

export const DELIVERY_TYPES = ["delivery", "recojo"] as const;
export type DeliveryType = (typeof DELIVERY_TYPES)[number];

export type OrderAction = "confirmar" | "preparar" | "despachar" | "entregar" | "cancelar";

export const ACTION_RESULT: Record<OrderAction, OrderStatus> = {
  confirmar: "confirmado",
  preparar: "preparado",
  despachar: "en_camino",
  entregar: "entregado",
  cancelar: "cancelado",
};

export const PAYMENT_LABELS: Record<OrderPayment, string> = {
  yape: "Yape",
  plin: "Plin",
  transferencia: "Transferencia",
  contraentrega: "Contraentrega",
};

export function statusLabel(status: OrderStatus, deliveryType: DeliveryType): string {
  if (status === "nuevo") return "Recibido";
  if (status === "confirmado") return "Confirmado";
  if (status === "preparado") return deliveryType === "recojo" ? "Listo para recoger" : "Preparado";
  if (status === "en_camino") return "En camino";
  if (status === "entregado") return "Entregado";
  return "Cancelado";
}

/** Acciones que admite un pedido según su estado. */
export function allowedActions(status: OrderStatus, deliveryType: DeliveryType): OrderAction[] {
  if (status === "nuevo") return ["confirmar", "cancelar"];
  if (status === "confirmado") return ["preparar", "cancelar"];
  if (status === "preparado") {
    return [deliveryType === "delivery" ? "despachar" : "entregar", "cancelar"];
  }
  if (status === "en_camino") return ["entregar", "cancelar"];
  return [];
}

/** Precio al público de un precio guardado sin IGV. */
export function priceWithIgv(netPrice: number): number {
  return computeTotals(netPrice).total;
}

export type PriceLine = {
  productId: number;
  quantity: number;
  netPrice: number;
  /** Precio por caja, si lo tiene: rige desde `boxQuantity` unidades. */
  boxQuantity?: number | null;
  boxNetPrice?: number | null;
};

const lineNet = (line: PriceLine) =>
  netAt(
    { net: line.netPrice, boxQuantity: line.boxQuantity ?? null, boxNet: line.boxNetPrice ?? null },
    line.quantity,
  );

export type PricingOptions = {
  deliveryType: DeliveryType;
  deliveryFee: number;
  /** Total de productos (con IGV) desde el que el delivery es gratis. 0 = nunca. */
  freeDeliveryFrom: number;
  /** Porcentaje de la promoción, 0 si no hay. */
  percent?: number;
};

export type Pricing = {
  lines: { productId: number; quantity: number; unitPrice: number; lineSubtotal: number }[];
  subtotal: number;
  igv: number;
  itemsTotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  missingForFreeDelivery: number;
};

export function priceOrder(lines: PriceLine[], options: PricingOptions): Pricing {
  const percent = Math.min(Math.max(options.percent ?? 0, 0), 90);

  const priced = lines.map((line) => {
    const unitPrice = round6(lineNet(line) * (1 - percent / 100));
    return {
      productId: line.productId,
      quantity: line.quantity,
      unitPrice,
      lineSubtotal: round2(unitPrice * line.quantity),
    };
  });

  // Se suma sin redondear para no perder céntimos de los precios con IGV incluido.
  const totals = computeTotals(priced.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));
  const listTotals = computeTotals(
    lines.reduce((sum, line) => sum + lineNet(line) * line.quantity, 0),
  );

  const reachesFree =
    options.freeDeliveryFrom > 0 && totals.total >= options.freeDeliveryFrom;
  const deliveryFee =
    options.deliveryType === "delivery" && !reachesFree && priced.length > 0
      ? round2(options.deliveryFee)
      : 0;

  return {
    lines: priced,
    subtotal: totals.subtotal,
    igv: totals.igv,
    itemsTotal: totals.total,
    discount: round2(listTotals.total - totals.total),
    deliveryFee,
    total: round2(totals.total + deliveryFee),
    missingForFreeDelivery:
      options.freeDeliveryFrom > 0 ? round2(Math.max(options.freeDeliveryFrom - totals.total, 0)) : 0,
  };
}

/** Vuelto a entregar, o null si lo recibido no alcanza. */
export function changeDue(total: number, tendered: number): number | null {
  if (!Number.isFinite(tendered)) return null;
  const change = round2(tendered - total);
  return change < 0 ? null : change;
}

/** Celular peruano de 9 dígitos; acepta espacios, guiones y el prefijo 51. */
export function normalizePhone(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("51")) digits = digits.slice(2);
  return /^9\d{8}$/.test(digits) ? digits : null;
}

export function whatsappLink(phone: string, text: string): string {
  const normalized = normalizePhone(phone);
  const target = normalized ? `51${normalized}` : "";
  return `https://wa.me/${target}?text=${encodeURIComponent(text)}`;
}

export function mailtoLink(email: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function orderNumber(id: number): string {
  return `P-${String(id).padStart(6, "0")}`;
}
