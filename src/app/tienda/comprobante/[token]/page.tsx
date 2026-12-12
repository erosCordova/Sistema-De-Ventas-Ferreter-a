"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ReceiptView } from "@/components/tienda/receipt-view";
import { api } from "@/lib/api";
import type { PublicReceipt } from "@/lib/store-types";

export default function ReceiptPage() {
  const { token } = useParams<{ token: string }>();
  const query = useQuery({
    queryKey: ["public-receipt", token],
    queryFn: () => api.get<PublicReceipt>(`/api/store/receipts/${encodeURIComponent(token)}`),
  });

  if (query.isPending) return <p className="t-loading">Buscando tu comprobante… La primera vez puede tardar un minuto.</p>;
  if (!query.data) {
    return (
      <div className="t-closed">
        <p>No pudimos abrir el comprobante. Revisa el enlace o inténtalo en un minuto.</p>
        <button type="button" className="t-primary" onClick={() => query.refetch()}>Reintentar</button>
      </div>
    );
  }
  return <ReceiptView receipt={query.data} />;
}
