"use client";

/** Cabecera y pie que comparten todas las páginas del cliente. */
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { StoreSettings } from "@/lib/store-types";
import { whatsappLink } from "@/core/store";
import { useCart } from "./cart";
import { BookIcon, CartIcon, SearchIcon } from "./icons";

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

export function StoreHeader({
  name,
  active,
  search,
  onSearch,
  onCart,
}: {
  name: string;
  active?: (typeof LINKS)[number]["href"];
  search?: string;
  onSearch?: (value: string) => void;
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
        <Link href="/tienda" className="t-brand">{name}</Link>
        {onSearch ? (
          <label className="t-search">
            <SearchIcon />
            <input type="search" aria-label="Buscar productos" placeholder="Busca cemento, tubos, focos, pintura" value={search} onChange={(event) => onSearch(event.target.value)} />
          </label>
        ) : null}
        <nav className="t-nav" aria-label="Secciones de la tienda">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} aria-current={active === link.href ? "page" : undefined}>
              {link.label}
            </Link>
          ))}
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
