/** Cada reporte del panel convertido a la forma que entiende el generador de PDF. */
import type { PdfColumn, PdfReport, PdfSection } from "@/core/pdf";
import { computeTotals, round2 } from "@/core/money";
import { PAYMENT_LABELS, priceWithIgv, statusLabel } from "@/core/store";
import { METHOD_LABELS, date, dateTime, integer, money, percent } from "@/lib/format";
import type { AdminOrder, Complaint, PublicOrder, PublicReceipt, PurchaseOrder } from "@/lib/store-types";
import type {
  BusinessReturn,
  CashMovement,
  CashSummary,
  CustomerList,
  KardexDetail,
  Product,
  Purchase,
  Report,
  Sale,
  Supplier,
} from "@/lib/types";

const left = (header: string, width: number): PdfColumn => ({ header, width });
const right = (header: string, width: number): PdfColumn => ({ header, width, align: "right" });
const method = (value: string) => METHOD_LABELS[value] ?? value;
const period = (from: string, to: string) => `Periodo: del ${date(from)} al ${date(to)}`;
const sum = <T>(rows: T[], value: (row: T) => number) => round2(rows.reduce((total, row) => total + value(row), 0));

export function salesReportPdf(report: Report): PdfReport {
  const { summary } = report;
  return {
    title: "Reporte de ventas",
    meta: [period(report.from, report.to)],
    landscape: true,
    sections: [
      {
        kind: "facts",
        title: "Resumen",
        items: [
          ["Vendido, con IGV", money(summary.net)],
          ["En caja", money(summary.counterTotal)],
          ["En la tienda en línea", money(summary.onlineTotal)],
          ["Número de ventas", integer(summary.salesCount)],
          ["Ticket promedio", money(summary.ticket)],
          ["Ganancia estimada (sin IGV)", money(summary.profit)],
          ["IGV de las ventas", money(summary.igv)],
          ["Devuelto", money(summary.refunded)],
          ["Delivery cobrado", money(summary.deliveryFees)],
        ],
      },
      {
        kind: "table",
        title: report.grouping === "dia" ? "Vendido por día" : "Vendido por mes",
        columns: [left(report.grouping === "dia" ? "Día" : "Mes", 3), right("Ventas", 1), right("Total", 2)],
        rows: report.series
          .filter((point) => point.count > 0 || point.total !== 0)
          .map((point) => [
            point.key.length === 7 ? `${point.key.slice(5)}/${point.key.slice(0, 4)}` : date(point.key),
            integer(point.count),
            money(point.total),
          ]),
      },
      {
        kind: "table",
        title: "Por medio de pago",
        columns: [left("Medio", 3), right("Ventas", 1), right("Total", 2)],
        rows: report.byMethod.map((row) => [method(row.method), integer(row.count), money(row.total)]),
      },
      {
        kind: "table",
        title: "Lo que más se vende",
        columns: [left("Código", 2), left("Producto", 6), right("Unidades", 1.4), right("Vendido", 2), right("Ganancia", 2)],
        rows: report.topProducts.map((row) => [row.sku, row.name, integer(row.units), money(row.total), money(row.profit)]),
      },
      {
        kind: "table",
        title: "Detalle de ventas",
        columns: [
          left("Nota de venta", 3), left("Fecha", 2), left("Cliente", 4), left("DNI o RUC", 2.4), left("Pago", 2.4),
          left("Canal", 1.8), left("Estado", 2), right("Total", 2), right("Devuelto", 1.8),
        ],
        rows: report.sales.map((sale) => [
          sale.number,
          date(sale.createdAt),
          sale.customerName,
          sale.customerDoc ?? "",
          method(sale.method),
          sale.channel === "linea" ? "En línea" : "Caja",
          sale.status === "anulada" ? "Anulada" : "Completada",
          money(sale.total),
          money(sale.refunded),
        ]),
      },
    ],
  };
}

export function salesHistoryPdf(sales: Sale[], from: string, to: string): PdfReport {
  const done = sales.filter((sale) => sale.status === "completada");
  return {
    title: "Historial de ventas",
    meta: [period(from, to)],
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [
          left("Comprobante", 2.6), left("Fecha", 2.8), left("Cliente", 4), left("Vendedor", 2.6), left("Pago", 2.4),
          right("Unidades", 1.6), right("Total", 2), left("Estado", 2),
        ],
        rows: sales.map((sale) => [
          sale.number ?? "—",
          dateTime(sale.createdAt),
          sale.customerName,
          sale.userName,
          method(sale.method),
          integer(sale.totalUnits),
          money(sale.total),
          sale.status === "anulada" ? "Anulada" : "Completada",
        ]),
        empty: "No hay ventas en el periodo.",
        totals: [["Ventas completadas", integer(done.length)], ["Total vendido", money(sum(done, (sale) => sale.total))]],
      },
    ],
  };
}

export function purchasesPdf(purchases: Purchase[], from: string, to: string): PdfReport {
  const valid = purchases.filter((purchase) => purchase.status === "registrada");
  return {
    title: "Compras recibidas",
    meta: [period(from, to)],
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [
          left("Compra", 2.2), left("Fecha", 2.8), left("Proveedor", 4), left("Documento", 3), left("Pago", 2),
          left("Estado", 1.8), right("Total", 2),
        ],
        rows: purchases.map((purchase) => [
          purchase.number ?? "—",
          dateTime(purchase.createdAt),
          purchase.supplierName,
          `${purchase.documentType} ${purchase.documentNumber ?? ""}`,
          method(purchase.method),
          purchase.status === "registrada" ? "Registrada" : "Anulada",
          money(purchase.total),
        ]),
        empty: "No hay compras en el periodo.",
        totals: [["Total comprado", money(sum(valid, (purchase) => purchase.total))]],
      },
      {
        kind: "table",
        title: "Productos comprados",
        columns: [left("Compra", 2.2), left("Código", 2), left("Producto", 6), right("Cantidad", 1.5), right("Costo unit.", 2), right("Importe", 2)],
        rows: valid.flatMap((purchase) =>
          purchase.items.map((item) => [
            purchase.number ?? "—", item.sku, item.name, integer(item.quantity), money(item.unitCost), money(item.lineSubtotal),
          ]),
        ),
        empty: "Sin productos.",
      },
    ],
  };
}

export const ORDER_STATUS_LABELS: Record<PurchaseOrder["status"], string> = {
  pendiente: "Pendiente",
  parcial: "Llegó en parte",
  recibida: "Recibida",
  anulada: "Anulada",
};

/** «Recibida» con productos que no llegaron se dice tal cual. */
export function orderStatusLabel(order: PurchaseOrder): string {
  if (order.status === "recibida" && order.items.some((item) => item.receivedQuantity < item.quantity)) return "Cerrada con faltantes";
  return ORDER_STATUS_LABELS[order.status];
}

function orderTable(order: PurchaseOrder, title?: string): PdfSection {
  const ordered = computeTotals(order.items.reduce((total, item) => total + item.quantity * item.unitCost, 0));
  const received = computeTotals(order.items.reduce((total, item) => total + item.receivedQuantity * item.unitCost, 0));
  const open = order.status === "pendiente" || order.status === "parcial";
  return {
    kind: "table",
    title,
    columns: [
      right("N.º", 1.1), left("Código", 2.2), left("Producto", 5.4), left("Unidad", 1.9), right("Pedido", 1.6),
      right("Llegó", 1.5), right(open ? "Falta" : "No llegó", 1.9), right("Costo", 2.1), right("Importe", 2.3),
    ],
    rows: order.items.map((item, index) => [
      String(index + 1),
      item.sku,
      item.name,
      item.unit,
      integer(item.quantity),
      integer(item.receivedQuantity),
      integer(order.status === "anulada" ? 0 : item.quantity - item.receivedQuantity),
      money(item.unitCost),
      money(round2(item.quantity * item.unitCost)),
    ]),
    totals: [
      ["Pedido sin IGV", money(ordered.subtotal)],
      ["IGV 18 %", money(ordered.igv)],
      ["Total pedido", money(ordered.total)],
      ["Total recibido", money(received.total)],
    ],
  };
}

export function purchaseOrderPdf(order: PurchaseOrder): PdfReport {
  return {
    title: `Orden de compra ${order.number}`,
    meta: [`Proveedor: ${order.supplierName}`, `Fecha: ${date(order.createdAt)} · Estado: ${orderStatusLabel(order)}`],
    sections: [orderTable(order), { kind: "text", text: "Los costos de cada producto no incluyen IGV." }],
  };
}

export function purchaseOrdersPdf(orders: PurchaseOrder[]): PdfReport {
  return {
    title: "Órdenes de compra",
    meta: [`${orders.length} ${orders.length === 1 ? "orden" : "órdenes"}`],
    sections: orders.length
      ? orders.map((order) =>
          orderTable(order, `${order.number} · ${order.supplierName} · ${date(order.createdAt)} · ${orderStatusLabel(order)}`),
        )
      : [{ kind: "text", text: "No hay órdenes de compra." }],
  };
}

export function inventoryPdf(products: Product[], filters: string[]): PdfReport {
  return {
    title: "Inventario de productos",
    meta: filters,
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [
          left("Código", 2.2), left("Producto", 6), left("Categoría", 2.8), left("Unidad", 1.8), right("Stock", 1.3),
          right("Mínimo", 1.5), right("Costo", 2), right("Precio con IGV", 2.2), right("Margen", 1.6), right("Valor", 2.2),
        ],
        rows: products.map((product) => [
          product.sku,
          product.active ? product.name : `${product.name} (inactivo)`,
          product.category,
          product.unit,
          integer(product.stock),
          integer(product.minStock),
          money(product.cost),
          money(priceWithIgv(product.net)),
          percent(product.margin),
          money(product.stockValue),
        ]),
        empty: "No hay productos.",
        totals: [["Productos", integer(products.length)], ["Valor del inventario", money(sum(products, (item) => item.stockValue))]],
      },
    ],
  };
}

export function kardexPdf(detail: KardexDetail, from: string, to: string): PdfReport {
  const { product, totals } = detail;
  return {
    title: `Kardex: ${product.name}`,
    meta: [`Código ${product.sku} · Unidad ${product.unit}`, period(from, to)],
    landscape: true,
    sections: [
      {
        kind: "facts",
        items: [
          ["Saldo inicial", integer(totals.initialBalance)],
          ["Entradas", integer(totals.entries)],
          ["Salidas", integer(totals.exits)],
          ["Saldo final", integer(totals.finalBalance)],
          ["Valorización", money(totals.stockValue)],
        ],
      },
      {
        kind: "table",
        title: "Movimientos",
        columns: [
          left("Fecha", 2.8), left("Tipo", 1.5), left("Motivo", 5), right("Cantidad", 1.6), right("Costo unit.", 1.9),
          right("Valor saldo", 2), right("Saldo", 1.3), left("Usuario", 2.4),
        ],
        rows: detail.movements.map((movement) => [
          dateTime(movement.createdAt),
          movement.kind === "entrada" ? "Entrada" : movement.kind === "salida" ? "Salida" : "Ajuste",
          movement.reason,
          integer(movement.quantity),
          money(movement.unitCost),
          money(movement.totalValue),
          integer(movement.balance),
          movement.userName,
        ]),
        empty: "Sin movimientos en el periodo.",
      },
    ],
  };
}

const SOURCE_LABELS: Record<string, string> = { venta: "Venta", compra: "Compra", devolucion: "Devolución", manual: "Manual" };

export function cashPdf(
  movements: CashMovement[],
  summary: CashSummary,
  from: string,
  to: string,
  filters: string[],
): PdfReport {
  return {
    title: "Movimientos de caja",
    meta: [period(from, to), ...filters],
    landscape: true,
    sections: [
      {
        kind: "facts",
        title: "Resumen del periodo",
        items: [
          ["Ingresos", money(summary.totalIncome)],
          ["Egresos", money(summary.totalExpense)],
          ["Saldo neto", money(summary.net)],
        ],
      },
      {
        kind: "table",
        title: "Por método",
        columns: [left("Método", 3), right("Ingresos", 2), right("Egresos", 2), right("Neto", 2)],
        rows: summary.byMethod.map((row) => [method(row.method), money(row.income), money(row.expense), money(row.net)]),
      },
      {
        kind: "table",
        title: "Movimientos",
        columns: [left("Fecha", 2.8), left("Concepto", 6), left("Origen", 1.8), left("Método", 2.4), left("Usuario", 2.6), right("Monto", 2)],
        rows: movements.map((movement) => [
          dateTime(movement.createdAt),
          movement.concept,
          SOURCE_LABELS[movement.source] ?? movement.source,
          method(movement.method),
          movement.userName,
          `${movement.kind === "egreso" ? "- " : ""}${money(movement.amount)}`,
        ]),
        empty: "Sin movimientos en el periodo.",
      },
    ],
  };
}

export function returnsPdf(returns: BusinessReturn[]): PdfReport {
  return {
    title: "Devoluciones",
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [
          left("Devolución", 2.2), left("Fecha", 2.8), left("Tipo", 1.5), left("Referencia", 2.2), left("Motivo", 5),
          left("Registró", 2.4), right("Total", 2),
        ],
        rows: returns.map((row) => [
          row.number ?? "—",
          dateTime(row.createdAt),
          row.type === "venta" ? "Venta" : "Compra",
          row.referenceNumber ?? `#${row.referenceId}`,
          row.reason,
          row.userName,
          money(row.total),
        ]),
        empty: "No hay devoluciones.",
      },
    ],
  };
}

export function customersPdf(customers: CustomerList["customers"], search: string): PdfReport {
  return {
    title: "Clientes",
    meta: search ? [`Búsqueda: ${search}`] : [],
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [
          left("Cliente", 4.5), left("DNI o RUC", 2.2), left("Celular", 2), left("Correo", 4), right("Compras", 1.4),
          right("Total comprado", 2.2), left("Último movimiento", 2.6),
        ],
        rows: customers.map((customer) => [
          customer.name,
          customer.doc ?? "",
          customer.phone ?? "",
          customer.email ?? "",
          integer(customer.purchases),
          money(customer.total),
          date(customer.lastAt),
        ]),
        empty: "No hay clientes.",
        totals: [["Clientes", integer(customers.length)], ["Total comprado", money(sum(customers, (item) => item.total))]],
      },
    ],
  };
}

export function onlineOrdersPdf(orders: AdminOrder[], group: string): PdfReport {
  return {
    title: "Pedidos en línea",
    meta: [`Grupo: ${group}`],
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [
          left("Pedido", 2), left("Fecha", 3.2), left("Cliente", 3), left("Entrega", 3), left("Pago", 2.2),
          left("Productos", 5), left("Estado", 2), right("Total", 1.8),
        ],
        rows: orders.map((order) => [
          order.number,
          dateTime(order.createdAt),
          `${order.customerName} ${order.customerPhone}`,
          order.deliveryType === "delivery" ? (order.address ?? "Delivery") : "Recoge en tienda",
          PAYMENT_LABELS[order.paymentMethod] ?? order.paymentMethod,
          order.items.map((item) => `${item.quantity} × ${item.name}`).join("; "),
          statusLabel(order.status, order.deliveryType),
          money(order.total),
        ]),
        empty: "No hay pedidos en este grupo.",
        totals: [["Pedidos", integer(orders.length)], ["Total", money(sum(orders, (order) => order.total))]],
      },
    ],
  };
}

export function suppliersPdf(suppliers: Supplier[]): PdfReport {
  return {
    title: "Proveedores",
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [left("Proveedor", 4), left("RUC", 2), left("Contacto", 3), left("Teléfono", 2), left("Correo", 3.6), left("Dirección", 4)],
        rows: suppliers.map((item) => [item.name, item.ruc, item.contactName ?? "", item.phone ?? "", item.email ?? "", item.address ?? ""]),
        empty: "No hay proveedores.",
      },
    ],
  };
}

export function complaintsPdf(complaints: Complaint[]): PdfReport {
  return {
    title: "Libro de Reclamaciones",
    landscape: true,
    sections: [
      {
        kind: "table",
        columns: [
          left("Hoja", 1.8), left("Fecha", 2), left("Tipo", 1.6), left("Cliente", 3), left("Producto o servicio", 3),
          left("Detalle", 5), left("Respuesta", 4), left("Estado", 2),
        ],
        rows: complaints.map((row) => [
          row.number,
          date(row.createdAt),
          row.kind === "reclamo" ? "Reclamo" : "Queja",
          `${row.name} · ${row.doc} · ${row.phone}`,
          row.itemDescription,
          `${row.detail} Pide: ${row.request}`,
          row.response ?? "",
          row.status === "pendiente" ? "Pendiente" : "Respondido",
        ]),
        empty: "No hay reclamaciones.",
      },
    ],
  };
}

const NOT_LEGAL = "Documento interno. No es boleta ni factura electrónica y no tiene validez ante la SUNAT.";
const docLabel = (doc: string) => (doc.length === 11 ? "RUC" : "DNI");
const RECEIPT_COLUMNS = [right("Cant.", 1), left("Producto", 6), left("Unidad", 1.6), right("Importe", 1.8)];

/** La nota de venta que se le entrega o envía al cliente. */
export function receiptPdf(receipt: PublicReceipt): PdfReport {
  const { store } = receipt;
  const address = [store.businessName, store.ruc ? `RUC ${store.ruc}` : "", store.businessAddress].filter(Boolean).join(", ");
  return {
    business: store.storeName,
    title: `Nota de venta ${receipt.number}`,
    meta: [
      address,
      `Fecha: ${dateTime(receipt.createdAt)}`,
      `Cliente: ${receipt.customerName}`,
      receipt.customerDoc ? `${docLabel(receipt.customerDoc)}: ${receipt.customerDoc}` : "",
      `Pago: ${method(receipt.method)}`,
      receipt.orderNumber ? `Pedido en línea: ${receipt.orderNumber}` : "",
      receipt.status === "anulada" ? "ANULADA: la compra fue devuelta por completo." : "",
    ].filter(Boolean),
    sections: [
      {
        kind: "table",
        columns: RECEIPT_COLUMNS,
        rows: receipt.lines.map((line) => [integer(line.quantity), line.name, line.unit, money(line.amount)]),
        totals: [
          ["Op. gravada", money(receipt.subtotal)],
          ["IGV 18 %", money(receipt.igv)],
          ...(receipt.deliveryFee > 0 ? [["Delivery", money(receipt.deliveryFee)] as [string, string]] : []),
          ["Total", money(round2(receipt.total + receipt.deliveryFee))],
          ...(receipt.refunded > 0 ? [["Devuelto", money(receipt.refunded)] as [string, string]] : []),
        ],
      },
      { kind: "text", text: NOT_LEGAL },
    ],
  };
}

/** El mismo documento desde la página donde el cliente sigue su pedido. */
export function orderReceiptPdf(order: PublicOrder): PdfReport {
  return {
    business: order.store.storeName,
    title: order.saleNumber ? `Nota de venta ${order.saleNumber}` : `Pedido ${order.number}`,
    meta: [
      `${order.saleNumber ? `Pedido ${order.number} · ` : "Estado: "}${statusLabel(order.status, order.deliveryType)}`,
      `Fecha: ${dateTime(order.createdAt)}`,
      `Cliente: ${order.customerName}`,
      order.customerDoc ? `${docLabel(order.customerDoc)}: ${order.customerDoc}` : "",
      `Pago: ${PAYMENT_LABELS[order.paymentMethod]}`,
    ].filter(Boolean),
    sections: [
      {
        kind: "table",
        columns: RECEIPT_COLUMNS,
        rows: order.items.map((item) => [integer(item.quantity), item.name, item.unit, money(item.amount)]),
        totals: [
          ...(order.discount > 0 ? [["Descuento aplicado", money(order.discount)] as [string, string]] : []),
          ...(order.deliveryType === "delivery"
            ? [["Delivery", order.deliveryFee === 0 ? "Gratis" : money(order.deliveryFee)] as [string, string]]
            : []),
          ["Total", money(order.total)],
          ["IGV incluido", money(order.igv)],
        ],
      },
      { kind: "text", text: NOT_LEGAL },
    ],
  };
}
