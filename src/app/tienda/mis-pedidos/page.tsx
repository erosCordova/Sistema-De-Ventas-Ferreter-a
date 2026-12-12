"use client";

import Link from "next/link";
import { useQueries } from "@tanstack/react-query";
import { useSavedOrders } from "@/components/tienda/my-orders";
import { StoreFooter, StoreHeader, useStoreInfo } from "@/components/tienda/shell";
import { statusLabel } from "@/core/store";
import { api } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { PublicOrder } from "@/lib/store-types";

export default function MyOrdersPage() {
  const { data: store } = useStoreInfo();
  const saved = useSavedOrders();
  const orders = useQueries({
    queries: saved.map((item) => ({
      queryKey: ["public-order", item.token],
      queryFn: () => api.get<PublicOrder>(`/api/store/orders/${encodeURIComponent(item.token)}`),
    })),
  });

  return (
    <>
      <StoreHeader name={store?.storeName ?? "Tienda"} active="/tienda/mis-pedidos" />
      <main className="t-page">
        <h1 className="t-title">Mis pedidos</h1>
        {saved.length === 0 ? (
          <section className="t-panel">
            <p>Aún no hay pedidos hechos desde este equipo.</p>
            <Link href="/tienda" className="t-primary">Ver el catálogo</Link>
          </section>
        ) : (
          <>
            <ul className="t-orders">
              {saved.map((item, index) => {
                const order = orders[index]?.data;
                return (
                  <li key={item.token}>
                    <Link href={`/tienda/pedido/${item.token}`}>
                      <span>
                        <strong>Pedido {item.number}</strong>
                        <small>{order ? `${date(order.createdAt)}, ${statusLabel(order.status, order.deliveryType)}` : orders[index]?.isError ? "No disponible" : "Consultando…"}</small>
                      </span>
                      <span className="t-line-price">{order ? money(order.total) : ""}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="t-note">Solo aparecen los pedidos hechos desde este equipo y navegador.</p>
          </>
        )}
      </main>
      {store ? <StoreFooter store={store} /> : null}
    </>
  );
}
