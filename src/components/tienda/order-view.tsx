import Link from "next/link";
import { PAYMENT_LABELS, statusLabel, whatsappLink, type OrderStatus } from "@/core/store";
import { date, dateTime, money } from "@/lib/format";
import type { PublicOrder } from "@/lib/store-types";
import { CheckIcon } from "./icons";

function headline(order: PublicOrder): string {
  const prepaid = order.paymentMethod !== "contraentrega";
  const titles: Record<OrderStatus, string> = {
    nuevo: prepaid ? "Recibimos tu pedido. Estamos revisando el pago." : "Recibimos tu pedido",
    confirmado: prepaid ? "Pago confirmado" : "Pedido confirmado",
    preparado: order.deliveryType === "recojo" ? "Ya puedes recoger tu pedido" : "Tu pedido está preparado",
    en_camino: "Tu pedido va en camino",
    entregado: "Entregado. Gracias por tu compra.",
    cancelado: "Pedido cancelado",
  };
  return titles[order.status];
}

export function OrderView({ order, url }: { order: PublicOrder; url: string }) {
  const steps: { status: OrderStatus; at: string | null }[] = [
    { status: "nuevo", at: order.createdAt },
    { status: "confirmado", at: order.confirmedAt },
    { status: "preparado", at: order.preparedAt },
    ...(order.deliveryType === "delivery" ? [{ status: "en_camino" as const, at: order.dispatchedAt }] : []),
    { status: "entregado", at: order.deliveredAt },
  ];
  const message = `Pedido ${order.number} de ${order.store.storeName}: ${url}`;

  return (
    <div className="t-order">
      <header className="t-order-head">
        <p>{order.store.storeName} · Pedido {order.number}</p>
        <h1>{headline(order)}</h1>
        {order.cancelReason ? <p>Motivo: {order.cancelReason}</p> : null}
      </header>

      {order.status !== "cancelado" ? (
        <ol className="t-steps">
          {steps.map((step) => (
            <li key={step.status} className={step.at ? "is-done" : ""}>
              <span className="t-dot">{step.at ? <CheckIcon /> : null}</span>
              <span>{statusLabel(step.status, order.deliveryType)}</span>
              <time>{step.at ? dateTime(step.at) : ""}</time>
            </li>
          ))}
        </ol>
      ) : null}

      <section className="t-receipt">
        <h2>{order.saleNumber ? `Nota de venta ${order.saleNumber}` : "Resumen del pedido"}</h2>
        <p className="t-note">
          {order.customerName}
          {order.customerDoc ? `, ${order.customerDoc.length === 11 ? "RUC" : "DNI"} ${order.customerDoc}` : ""}
          {`, ${date(order.createdAt)}, ${PAYMENT_LABELS[order.paymentMethod]}`}
        </p>
        <ul className="t-receipt-lines">
          {order.items.map((item) => (
            <li key={item.productId}>
              <span>{item.quantity} × {item.name}</span>
              <span>{money(item.amount)}</span>
            </li>
          ))}
        </ul>
        <dl className="t-totals">
          {order.discount > 0 ? <div className="t-ok"><dt>Descuento aplicado</dt><dd>{money(order.discount)}</dd></div> : null}
          {order.deliveryType === "delivery" ? (
            <div><dt>Delivery</dt><dd>{order.deliveryFee === 0 ? "Gratis" : money(order.deliveryFee)}</dd></div>
          ) : null}
          <div className="t-grand"><dt>Total</dt><dd>{money(order.total)}</dd></div>
          <div><dt>IGV incluido en los productos</dt><dd>{money(order.igv)}</dd></div>
        </dl>
        <p className="t-note">Este documento no reemplaza a la boleta o factura electrónica.</p>
      </section>

      <div className="t-actions">
        <button type="button" className="t-secondary" onClick={() => window.print()}>Imprimir o guardar en PDF</button>
        <a className="t-secondary" href={whatsappLink("", message)} target="_blank" rel="noreferrer">Compartir por WhatsApp</a>
        {order.store.whatsapp ? (
          <a className="t-secondary" href={whatsappLink(order.store.whatsapp, `Hola, consulto por mi pedido ${order.number}`)} target="_blank" rel="noreferrer">Escribir a la tienda</a>
        ) : null}
        <Link className="t-link" href="/tienda">Volver a la tienda</Link>
      </div>
    </div>
  );
}
