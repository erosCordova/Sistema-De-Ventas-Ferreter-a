"use client";

import { useEffect, useState } from "react";
import { priceOrder, priceWithIgv, whatsappLink } from "@/core/store";
import { money } from "@/lib/format";
import type { Catalogue, CatalogueProduct, Promo } from "@/lib/store-types";
import type { Cart } from "./cart";
import { Checkout, emptyForm, type CheckoutForm } from "./checkout";
import { Huincha } from "./huincha";
import { CartIcon, CloseIcon, ProductArt, SearchIcon } from "./icons";

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

type Line = { product: CatalogueProduct; quantity: number };

function Stepper({ product, quantity, onQuantity }: { product: CatalogueProduct; quantity: number; onQuantity: (id: number, quantity: number) => void }) {
  return (
    <div className="t-stepper">
      <button type="button" aria-label={`Quitar uno de ${product.name}`} onClick={() => onQuantity(product.id, quantity - 1)}>−</button>
      <span aria-live="polite">{quantity}</span>
      <button type="button" aria-label={`Agregar uno de ${product.name}`} disabled={quantity >= product.available} onClick={() => onQuantity(product.id, quantity + 1)}>+</button>
    </div>
  );
}

function ProductCard({ product, quantity, onQuantity }: { product: CatalogueProduct; quantity: number; onQuantity: (id: number, quantity: number) => void }) {
  const soldOut = product.available === 0;
  return (
    <article className={soldOut ? "t-card is-out" : "t-card"}>
      <div className="t-thumb">
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <ProductArt category={product.category} />
        )}
      </div>
      <h2>{product.name}</h2>
      {product.description ? <p className="t-desc">{product.description}</p> : null}
      <p className={soldOut ? "t-stock is-out" : product.available <= 5 ? "t-stock is-low" : "t-stock"}>
        {soldOut ? "Agotado" : product.available <= 5 ? `Quedan ${product.available}` : "En stock"}
      </p>
      <div className="t-card-foot">
        <p className="t-price">
          {money(priceWithIgv(product.netPrice))}
          <small>por {product.unit.toLowerCase()}</small>
        </p>
        {quantity > 0 ? (
          <Stepper product={product} quantity={quantity} onQuantity={onQuantity} />
        ) : (
          <button type="button" className="t-add" disabled={soldOut} aria-label={`Agregar ${product.name}`} onClick={() => onQuantity(product.id, 1)}>+</button>
        )}
      </div>
    </article>
  );
}

function CartLines({ lines, onQuantity }: { lines: Line[]; onQuantity: (id: number, quantity: number) => void }) {
  if (lines.length === 0) {
    return <p className="t-note">Tu carrito está vacío. Agrega productos del catálogo.</p>;
  }
  return (
    <ul className="t-lines">
      {lines.map(({ product, quantity }) => (
        <li key={product.id}>
          <div>
            <p className="t-line-name">{product.name}</p>
            <p className="t-line-price">{money(priceWithIgv(product.netPrice * quantity))}</p>
          </div>
          <Stepper product={product} quantity={quantity} onQuantity={onQuantity} />
        </li>
      ))}
    </ul>
  );
}

export function StoreView({
  catalogue,
  cart,
  onQuantity,
  onCheckPromo,
  onSubmit,
}: {
  catalogue: Catalogue;
  cart: Cart;
  onQuantity: (productId: number, quantity: number) => void;
  onCheckPromo: (code: string, phone: string) => Promise<Promo>;
  onSubmit: (order: Record<string, unknown>) => Promise<void>;
}) {
  const { store, products, categories } = catalogue;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [drawer, setDrawer] = useState<"carrito" | "datos" | null>(null);
  const [form, setForm] = useState<CheckoutForm>(() => emptyForm(store));
  const [promo, setPromo] = useState<Promo | null>(null);

  useEffect(() => {
    if (!drawer) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawer(null);
    };
    document.addEventListener("keydown", close);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", close);
      document.body.style.overflow = "";
    };
  }, [drawer]);

  const lines: Line[] = products.flatMap((product) => {
    const quantity = Math.min(cart[product.id] ?? 0, product.available);
    return quantity > 0 ? [{ product, quantity }] : [];
  });
  const priceLines = lines.map((line) => ({ productId: line.product.id, quantity: line.quantity, netPrice: line.product.netPrice }));
  const listTotal = priceOrder(priceLines, { deliveryType: "recojo", deliveryFee: 0, freeDeliveryFrom: 0 }).itemsTotal;
  const activePromo = promo && listTotal >= promo.minTotal ? promo : null;
  const pricing = priceOrder(priceLines, {
    deliveryType: form.deliveryType,
    deliveryFee: store.deliveryFee,
    freeDeliveryFrom: store.freeDeliveryFrom,
    percent: activePromo?.percent,
  });
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);

  const needle = normalize(search.trim());
  const visible = products.filter(
    (product) =>
      (!category || product.category === category) &&
      (!needle || normalize(`${product.name} ${product.category}`).includes(needle)),
  );

  async function submit() {
    await onSubmit({
      ...form,
      voucher: form.voucher || undefined,
      cashTendered: form.cashTendered ? Number(form.cashTendered) : undefined,
      promoCode: activePromo?.code ?? "",
      items: lines.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
    });
  }

  if (!store.enabled) {
    return (
      <div className="t-closed">
        <h1>{store.storeName}</h1>
        <p>La tienda en línea abre pronto.</p>
        {store.whatsapp ? (
          <a className="t-primary" href={whatsappLink(store.whatsapp, "Hola, quiero hacer un pedido")}>Escríbenos por WhatsApp</a>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <header className="t-header">
        <div className="t-wrap">
          <div className="t-brand">
            <h1>{store.storeName}</h1>
            <button type="button" className="t-cart-button" aria-label={`Ver carrito, ${units} productos`} onClick={() => setDrawer("carrito")}>
              <CartIcon />
              {units > 0 ? <span>{units}</span> : null}
            </button>
          </div>
          <label className="t-search">
            <SearchIcon />
            <input type="search" aria-label="Buscar productos" placeholder="Busca cemento, tubos, focos" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
        </div>
      </header>

      <div className="t-wrap t-layout">
        <main>
          <nav className="t-cats" aria-label="Categorías">
            {["", ...categories].map((item) => (
              <button key={item} type="button" className={category === item ? "is-on" : ""} aria-pressed={category === item} onClick={() => setCategory(item)}>
                {item || "Todo"}
              </button>
            ))}
          </nav>
          {visible.length === 0 ? (
            <p className="t-note">
              {products.length === 0 ? "Aún no hay productos publicados." : "No encontramos ese producto. Prueba con otra palabra."}
            </p>
          ) : (
            <div className="t-grid">
              {visible.map((product) => (
                <ProductCard key={product.id} product={product} quantity={Math.min(cart[product.id] ?? 0, product.available)} onQuantity={onQuantity} />
              ))}
            </div>
          )}
          {store.whatsapp ? (
            <p className="t-foot">
              ¿No encuentras algo? <a href={whatsappLink(store.whatsapp, "Hola, estoy buscando un producto")}>Pregúntanos por WhatsApp</a>
            </p>
          ) : null}
        </main>

        <aside className="t-aside" aria-label="Tu carrito">
          <h2>Tu pedido</h2>
          <Huincha store={store} itemsTotal={pricing.itemsTotal} />
          <CartLines lines={lines} onQuantity={onQuantity} />
          <button type="button" className="t-primary" disabled={lines.length === 0} onClick={() => setDrawer("datos")}>
            <span>Continuar</span>
            <span>{money(pricing.itemsTotal)}</span>
          </button>
        </aside>
      </div>

      <div className="t-bar">
        <Huincha store={store} itemsTotal={pricing.itemsTotal} />
        <button type="button" className="t-bar-button" onClick={() => setDrawer("carrito")}>
          <span>Ver carrito</span>
          <span>{money(pricing.itemsTotal)}</span>
        </button>
      </div>

      {drawer ? (
        <div className="t-overlay" onClick={() => setDrawer(null)}>
          <section className="t-drawer" role="dialog" aria-modal="true" aria-label={drawer === "carrito" ? "Tu carrito" : "Completa tu pedido"} onClick={(event) => event.stopPropagation()}>
            <div className="t-drawer-head">
              <h2>{drawer === "carrito" ? "Tu carrito" : "Completa tu pedido"}</h2>
              <button type="button" className="t-close" aria-label="Cerrar" onClick={() => setDrawer(null)}><CloseIcon /></button>
            </div>
            <div className="t-drawer-body">
              {drawer === "carrito" || lines.length === 0 ? (
                <>
                  <Huincha store={store} itemsTotal={pricing.itemsTotal} />
                  <CartLines lines={lines} onQuantity={onQuantity} />
                  <button type="button" className="t-primary" disabled={lines.length === 0} onClick={() => setDrawer("datos")}>
                    <span>Continuar</span>
                    <span>{money(pricing.itemsTotal)}</span>
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="t-link" onClick={() => setDrawer("carrito")}>Volver al carrito</button>
                  <Checkout store={store} form={form} pricing={pricing} promo={activePromo} onChange={(patch) => setForm((current) => ({ ...current, ...patch }))} onPromo={setPromo} onCheckPromo={onCheckPromo} onSubmit={submit} />
                </>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
