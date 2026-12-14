"use client";

import Link from "next/link";
import { whatsappLink } from "@/core/store";
import { round2 } from "@/core/money";
import { METHOD_LABELS, dateTime, money } from "@/lib/format";
import { downloadPdf, sharePdf, useCanSharePdf } from "@/lib/pdf-download";
import { receiptPdf } from "@/lib/report-pdfs";
import type { PublicReceipt } from "@/lib/store-types";

export function ReceiptView({ receipt }: { receipt: PublicReceipt }) {
  const { store } = receipt;
  const voided = receipt.status === "anulada";
  const canShare = useCanSharePdf();
  const filename = `nota-de-venta-${receipt.number}.pdf`;

  return (
    <div className="t-order">
      <header className="t-order-head">
        <p>{store.storeName}</p>
        <h1>Nota de venta <span style={{ whiteSpace: "nowrap" }}>{receipt.number}</span></h1>
        {voided ? <p>Anulada: la compra fue devuelta por completo.</p> : null}
      </header>

      <section className="t-receipt">
        {store.businessName || store.ruc || store.businessAddress ? (
          <p className="t-note">
            {[store.businessName, store.ruc ? `RUC ${store.ruc}` : "", store.businessAddress].filter(Boolean).join(", ")}
          </p>
        ) : null}
        <dl className="t-totals">
          <div><dt>Fecha</dt><dd>{dateTime(receipt.createdAt)}</dd></div>
          <div><dt>Cliente</dt><dd>{receipt.customerName}</dd></div>
          {receipt.customerDoc ? (
            <div><dt>{receipt.customerDoc.length === 11 ? "RUC" : "DNI"}</dt><dd>{receipt.customerDoc}</dd></div>
          ) : null}
          <div><dt>Pago</dt><dd>{METHOD_LABELS[receipt.method] ?? receipt.method}</dd></div>
          {receipt.orderNumber ? <div><dt>Pedido en línea</dt><dd>{receipt.orderNumber}</dd></div> : null}
        </dl>

        <ul className="t-receipt-lines">
          {receipt.lines.map((line, index) => (
            <li key={index}>
              <span>{line.quantity} × {line.name}</span>
              <span>{money(line.amount)}</span>
            </li>
          ))}
        </ul>

        <dl className="t-totals">
          <div><dt>Op. gravada</dt><dd>{money(receipt.subtotal)}</dd></div>
          <div><dt>IGV 18 %</dt><dd>{money(receipt.igv)}</dd></div>
          {receipt.deliveryFee > 0 ? <div><dt>Delivery</dt><dd>{money(receipt.deliveryFee)}</dd></div> : null}
          <div className="t-grand"><dt>Total</dt><dd>{money(round2(receipt.total + receipt.deliveryFee))}</dd></div>
          {receipt.refunded > 0 ? <div className="t-ok"><dt>Devuelto</dt><dd>{money(receipt.refunded)}</dd></div> : null}
        </dl>
        <p className="t-legal">
          Documento interno. No es boleta ni factura electrónica y no tiene validez ante la SUNAT.
        </p>
      </section>

      <div className="t-actions">
        <button type="button" className="t-primary" onClick={() => downloadPdf(filename, receiptPdf(receipt))}>Descargar PDF</button>
        {canShare ? (
          <button type="button" className="t-secondary" onClick={() => void sharePdf(filename, receiptPdf(receipt))}>Enviar el PDF</button>
        ) : null}
        <button type="button" className="t-secondary" onClick={() => window.print()}>Imprimir</button>
        {store.whatsapp ? (
          <a className="t-secondary" href={whatsappLink(store.whatsapp, `Hola, consulto por mi nota de venta ${receipt.number}`)} target="_blank" rel="noreferrer">Escribir a la tienda</a>
        ) : null}
        <Link className="t-link" href="/tienda">Ir a la tienda</Link>
      </div>
    </div>
  );
}
