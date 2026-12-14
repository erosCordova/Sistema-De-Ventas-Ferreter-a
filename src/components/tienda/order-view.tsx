"use client";

import Link from "next/link";
import { PAYMENT_LABELS, mailtoLink, statusLabel, whatsappLink, type OrderStatus } from "@/core/store";
import { date, dateTime, money } from "@/lib/format";
import { downloadPdf, sharePdf, useCanSharePdf } from "@/lib/pdf-download";
import { orderReceiptPdf } from "@/lib/report-pdfs";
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
  const message = `Nota de venta del pedido ${order.number} de ${order.store.storeName}: ${url}`;
  const canShare = useCanSharePdf();
  const filename = order.saleNumber ? `nota-de-venta-${order.saleNumber}.pdf` : `pedido-${order.number}.pdf`;
  const current = order.status === "entregado" ? -1 : steps.reduce((last, step, index) => (step.at ? index : last), 0);

  return (
    <div className="t-order">
      <header className="t-order-head">
        <p>
          {order.store.storeName}, pedido {order.number}
        </p>
        <h1>{headline(order)}</h1>
        {order.cancelReason ? <p>Motivo: {order.cancelReason}</p> : null}
      </header>

      {order.status !== "cancelado" ? (
        <ol className="t-steps">
          {steps.map((step, index) => (
            <li key={step.status} className={index === current ? "is-current" : step.at ? "is-done" : ""} aria-current={index === current ? "step" : undefined}>
              <span className="t-dot">{step.at && index !== current ? <CheckIcon /> : null}</span>
              <span>{statusLabel(step.status, order.deliveryType)}</span>
              <time>{step.at ? dateTime(step.at) : ""}</time>
            </li>
          ))}
        </ol>
      ) : null}

      <section className="t-receipt">
        <h2>{order.saleNumber ? `Nota de venta ${order.saleNumber}` : "Tu compra"}</h2>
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
      </section>

      <div className="t-actions">
        <a className="t-whatsapp" href={whatsappLink("", message)} target="_blank" rel="noreferrer">Recibir nota de venta por WhatsApp</a>
        <a className="t-secondary" href={mailtoLink("", `Pedido ${order.number}`, message)}>Recibirla por correo</a>
        <button type="button" className="t-secondary" onClick={() => downloadPdf(filename, orderReceiptPdf(order))}>Descargar PDF</button>
        {canShare ? (
          <button type="button" className="t-secondary" onClick={() => void sharePdf(filename, orderReceiptPdf(order))}>Enviar el PDF</button>
        ) : null}
        <button type="button" className="t-secondary" onClick={() => window.print()}>Imprimir</button>
        {order.store.whatsapp ? (
          <a className="t-secondary" href={whatsappLink(order.store.whatsapp, `Hola, consulto por mi pedido ${order.number}`)} target="_blank" rel="noreferrer">Escribir a la tienda</a>
        ) : null}
        <p className="t-note">La nota de venta no reemplaza a la boleta o factura electrónica.</p>
        <Link className="t-link" href="/tienda">Volver a la tienda</Link>
      </div>
    </div>
  );
}
