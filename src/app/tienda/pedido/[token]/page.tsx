"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { OrderView } from "@/components/tienda/order-view";
import { api } from "@/lib/api";
import type { PublicOrder } from "@/lib/store-types";

export default function OrderPage() {
  const { token } = useParams<{ token: string }>();
  const query = useQuery({
    queryKey: ["public-order", token],
    queryFn: () => api.get<PublicOrder>(`/api/store/orders/${encodeURIComponent(token)}`),
    refetchInterval: 30_000,
  });

  if (query.isPending) return <p className="t-loading">Buscando tu pedido…</p>;
  if (!query.data) {
    return (
      <div className="t-closed">
        <p>No encontramos ese pedido. Revisa el enlace o inténtalo en un minuto.</p>
        <button type="button" className="t-primary" onClick={() => query.refetch()}>Reintentar</button>
      </div>
    );
  }
  return <OrderView order={query.data} url={window.location.href} />;
}
