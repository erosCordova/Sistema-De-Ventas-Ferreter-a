"use client";

import Link from "next/link";
import { StoreFooter, StoreHeader, useStoreInfo } from "@/components/tienda/shell";
import { availableMethods } from "@/components/tienda/checkout";
import { PAYMENT_LABELS, whatsappLink } from "@/core/store";
import { money } from "@/lib/format";

export default function AboutPage() {
  const { data: store, isPending, refetch } = useStoreInfo();
  if (isPending) return <p className="t-loading">Cargando…</p>;
  if (!store) {
    return (
      <div className="t-closed">
        <p>No pudimos cargar la información. Inténtalo en un minuto.</p>
        <button type="button" className="t-primary" onClick={() => refetch()}>Reintentar</button>
      </div>
    );
  }

  const methods = availableMethods(store);
  return (
    <>
      <StoreHeader name={store.storeName} active="/tienda/nosotros" />
      <main className="t-page">
        <section className="t-hero">
          <h1>Sobre {store.storeName}</h1>
          <p>{store.about || "Somos tu ferretería del barrio, ahora también con pedidos en línea."}</p>
        </section>

        <div className="t-two">
          <section className="t-panel">
            <h2>Visítanos</h2>
            <dl className="t-facts">
              <dt>Dirección</dt>
              <dd>{store.businessAddress || store.pickupAddress || "Consúltanos por WhatsApp"}</dd>
              <dt>Horario</dt>
              <dd>{store.openingHours || "Consúltanos por WhatsApp"}</dd>
            </dl>
            {store.whatsapp ? (
              <a className="t-whatsapp" href={whatsappLink(store.whatsapp, "Hola, tengo una consulta")} target="_blank" rel="noreferrer">Escríbenos por WhatsApp</a>
            ) : null}
          </section>

          <section className="t-panel">
            <h2>Entrega</h2>
            <dl className="t-facts">
              {store.deliveryEnabled ? (
                <>
                  <dt>Delivery</dt>
                  <dd>
                    {money(store.deliveryFee)}
                    {store.freeDeliveryFrom > 0 ? `, gratis desde ${money(store.freeDeliveryFrom)}` : ""}
                  </dd>
                  {store.deliveryArea ? (
                    <>
                      <dt>Zona de reparto</dt>
                      <dd>{store.deliveryArea}</dd>
                    </>
                  ) : null}
                </>
              ) : null}
              <dt>Recojo en tienda</dt>
              <dd>{store.pickupAddress || store.businessAddress || "Gratis, en nuestro local"}</dd>
            </dl>
          </section>
        </div>

        <section className="t-panel">
          <h2>Formas de pago</h2>
          {methods.length > 0 ? (
            <ul className="t-tags">
              {methods.map((method) => (
                <li key={method}>{PAYMENT_LABELS[method]}</li>
              ))}
            </ul>
          ) : (
            <p className="t-note">Consúltanos por WhatsApp.</p>
          )}
        </section>

        <Link href="/tienda" className="t-primary">Ver el catálogo</Link>
      </main>
      <StoreFooter store={store} />
    </>
  );
}
