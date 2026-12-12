"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useCart } from "@/components/tienda/cart";
import { rememberOrder } from "@/components/tienda/my-orders";
import { StoreView } from "@/components/tienda/store-view";
import { ApiError, api } from "@/lib/api";
import type { Catalogue, OrderReceipt, Promo } from "@/lib/store-types";

/** Convierte un error de la API en el mensaje concreto que debe leer el cliente. */
function readable(error: unknown): Error {
  if (error instanceof ApiError) {
    const issues = (error.details as { issues?: { message: string }[] } | undefined)?.issues;
    return new Error(issues?.[0]?.message ?? error.message);
  }
  return error instanceof Error ? error : new Error("Algo salió mal. Inténtalo de nuevo.");
}

export default function StorePage() {
  return (
    <Suspense fallback={<p className="t-loading">Cargando el catálogo…</p>}>
      <Store />
    </Suspense>
  );
}

function Store() {
  const router = useRouter();
  const startInCart = useSearchParams().get("carrito") === "1";
  const { cart, setQuantity, clear } = useCart();
  const query = useQuery({
    queryKey: ["catalogue"],
    queryFn: () => api.get<Catalogue>("/api/store"),
    refetchInterval: 60_000,
  });

  if (query.isPending) return <p className="t-loading">Cargando el catálogo…</p>;
  if (!query.data) {
    return (
      <div className="t-closed">
        <p>No pudimos cargar la tienda. Si es la primera visita del día, puede tardar un minuto.</p>
        <button type="button" className="t-primary" onClick={() => query.refetch()}>Reintentar</button>
      </div>
    );
  }

  return (
    <StoreView
      catalogue={query.data}
      startInCart={startInCart}
      cart={cart}
      onQuantity={setQuantity}
      onCheckPromo={async (code, phone) => {
        try {
          return await api.post<Promo>("/api/store/promo", { code, phone });
        } catch (error) {
          throw readable(error);
        }
      }}
      onSubmit={async (order) => {
        try {
          const receipt = await api.post<OrderReceipt>("/api/store/orders", order);
          rememberOrder(receipt);
          clear();
          router.push(`/tienda/pedido/${receipt.token}`);
        } catch (error) {
          void query.refetch();
          throw readable(error);
        }
      }}
    />
  );
}
