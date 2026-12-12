"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { StoreHeader, useStoreInfo } from "@/components/tienda/shell";
import { api } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { Complaint } from "@/lib/store-types";

export default function ComplaintReceiptPage() {
  const { token } = useParams<{ token: string }>();
  const { data: store } = useStoreInfo();
  const query = useQuery({
    queryKey: ["complaint", token],
    queryFn: () => api.get<Complaint>(`/api/store/complaints/${encodeURIComponent(token)}`),
  });

  if (query.isPending) return <p className="t-loading">Buscando tu hoja…</p>;
  if (!query.data) {
    return (
      <div className="t-closed">
        <p>No encontramos esa hoja. Revisa el enlace o inténtalo en un minuto.</p>
        <button type="button" className="t-primary" onClick={() => query.refetch()}>Reintentar</button>
      </div>
    );
  }

  const sheet = query.data;
  const rows: [string, string][] = [
    ["Proveedor", [store?.businessName || store?.storeName, store?.ruc ? `RUC ${store.ruc}` : "", store?.businessAddress].filter(Boolean).join(", ")],
    ["Cliente", `${sheet.name}, documento ${sheet.doc}`],
    ["Contacto", `${sheet.phone}, ${sheet.email}`],
    ["Domicilio", sheet.address],
    ...(sheet.guardian ? ([["Apoderado", sheet.guardian]] as [string, string][]) : []),
    [sheet.itemType === "producto" ? "Producto" : "Servicio", `${sheet.itemDescription}${sheet.amount !== null ? `, ${money(sheet.amount)}` : ""}`],
    ["Detalle", sheet.detail],
    ["Pedido del cliente", sheet.request],
    ["Respuesta de la tienda", sheet.response ?? "Pendiente. El plazo máximo es de 15 días hábiles."],
  ];

  return (
    <>
      <StoreHeader name={store?.storeName ?? "Tienda"} />
      <main className="t-page">
        <section className="t-panel">
          <h1 className="t-title">
            {sheet.kind === "reclamo" ? "Reclamo" : "Queja"} {sheet.number}
          </h1>
          <p className="t-note">Registrado el {date(sheet.createdAt)}. Guarda o imprime esta hoja: es tu constancia.</p>
          <dl className="t-facts">
            {rows.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="t-actions">
          <button type="button" className="t-secondary" onClick={() => window.print()}>Imprimir o guardar en PDF</button>
          <Link className="t-link" href="/tienda">Volver a la tienda</Link>
        </div>
      </main>
    </>
  );
}
