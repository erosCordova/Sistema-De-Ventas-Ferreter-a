"use client";

/** Cabecera y pie que comparten todas las páginas del cliente. */
import Link from "next/link";
import { Marquee } from "@/components/fx/effects";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { StoreSettings } from "@/lib/store-types";
import { whatsappLink } from "@/core/store";
import { useCart } from "./cart";
import { BookIcon, CartIcon } from "./icons";

export function useStoreInfo() {
  return useQuery({
    queryKey: ["store-info"],
    queryFn: () => api.get<StoreSettings>("/api/store/info"),
    staleTime: 60_000,
  });
}

const LINKS = [
  { href: "/tienda", label: "Catálogo" },
  { href: "/tienda/nosotros", label: "Nosotros" },
  { href: "/tienda/mis-pedidos", label: "Mis pedidos" },
] as const;

const TAPE = ["Pernos", "Tornillos", "Tarugos", "Arandelas", "Tuercas", "Armellas"];

export function StoreHeader({
  name,
  active,
  onCart,
}: {
  name: string;
  active?: (typeof LINKS)[number]["href"];
  /** En el catálogo abre el carrito; en las demás páginas se vuelve a él. */
  onCart?: () => void;
}) {
  const { cart } = useCart();
  const units = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
  const badge = (
    <>
      <CartIcon />
      {units > 0 ? <span>{units}</span> : null}
    </>
  );

  return (
    <header className="t-header">
      <div className="t-wrap t-head-row">
        <Link href="/tienda" className="t-brand">
          <i aria-hidden="true" />
          {name}
        </Link>
        <nav className="t-nav" aria-label="Secciones de la tienda">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} aria-current={active === link.href ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
          <Link href="/tienda/reclamaciones" aria-label="Libro de Reclamaciones" title="Libro de Reclamaciones">
            <BookIcon />
          </Link>
        </nav>
        {onCart ? (
          <button type="button" className="t-cart-button is-catalog" aria-label={`Ver carrito, ${units} productos`} onClick={onCart}>
            {badge}
          </button>
        ) : (
          <Link className="t-cart-button" aria-label={`Ver carrito, ${units} productos`} href="/tienda?carrito=1">
            {badge}
          </Link>
        )}
      </div>
    </header>
  );
}

export function StoreFooter({ store }: { store: StoreSettings }) {
  return (
    <footer className="t-footer">
      <div className="t-tape" aria-hidden="true">
        <Marquee items={[store.storeName, "Tienda en línea"]} seconds={50} />
        <div className="outline-text">
          <Marquee items={TAPE} seconds={60} reverse />
        </div>
      </div>
      <div className="t-wrap t-foot-grid">
        <div>
          <p className="t-foot-name">{store.storeName}</p>
          {store.businessAddress ? <p>{store.businessAddress}</p> : null}
          {store.openingHours ? <p>{store.openingHours}</p> : null}
        </div>
        <ul>
          <li><Link href="/tienda/nosotros">Sobre nosotros</Link></li>
          <li><Link href="/tienda/mis-pedidos">Mis pedidos</Link></li>
          {store.whatsapp ? (
            <li><a href={whatsappLink(store.whatsapp, "Hola, tengo una consulta")} target="_blank" rel="noreferrer">Escríbenos por WhatsApp</a></li>
          ) : null}
        </ul>
        <div>
          <Link href="/tienda/reclamaciones" className="t-book">
            <BookIcon /> Libro de Reclamaciones
          </Link>
          {store.businessName || store.ruc ? (
            <p className="t-foot-legal">
              {store.businessName}
              {store.ruc ? ` RUC ${store.ruc}` : ""}
            </p>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
